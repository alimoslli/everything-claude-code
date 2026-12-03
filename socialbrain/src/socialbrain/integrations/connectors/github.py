"""GitHub connector (official REST API, OAuth app).

Reads the consenting user's profile, repositories (languages, topics), organisations and the
accounts they follow. Languages and topics are evidence for skills and interests, never facts.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable
from datetime import datetime

import httpx

from ...models import utcnow
from ..base import (
    ApiConnector,
    ConnectorSpec,
    ContactRef,
    Interpretation,
    NormalizedRecord,
    ProviderUnavailable,
    RateLimited,
    ScopeSpec,
    Signal,
    TokenExpired,
    TokenRevoked,
    TokenSet,
    TransientError,
)

API = "https://api.github.com"

LANGUAGE_TO_SKILL = {
    "Python": "python", "JavaScript": "javascript", "TypeScript": "typescript", "Rust": "rust",
    "Go": "golang", "Java": "java", "C++": "c++", "Swift": "swift", "Kotlin": "kotlin",
    "Solidity": "blockchain", "HCL": "cloud infrastructure", "Dockerfile": "devops", "Jupyter Notebook": "data science",
    "R": "data science", "SQL": "databases", "PLpgSQL": "databases", "GDScript": "game development",
}


class GitHubConnector(ApiConnector):
    spec = ConnectorSpec(
        provider="github",
        title="GitHub",
        route="api",
        summary="Languages, topics and projects from your repositories; who you follow.",
        scopes=[
            ScopeSpec("read:user", "Read your profile (name, bio, location).", True, ("profession", "location")),
            ScopeSpec("repo:public", "Read your public repositories (languages, topics).", False, ("skill", "interest", "project")),
            ScopeSpec("user:follow:read", "Read the accounts you follow, to find mutual members.", False, ("social_graph",)),
            ScopeSpec("read:org", "Read your organisation memberships.", False, ("community",)),
        ],
        capabilities=("skill", "interest", "project", "social_graph", "community", "profession"),
        default_retention_days=180,
        data_policy="Stores repository metadata (names, languages, topics) encrypted. Never reads code.",
        fallback="Skills and projects can be stated natively; follow graph is replaced by first-party ties.",
        feasibility="BUILD NOW (API)",
    )
    authorize_endpoint = "https://github.com/login/oauth/authorize"

    # ---- auth ---------------------------------------------------------------------------
    def exchange_code(self, code: str) -> TokenSet:
        r = self.client.post(
            "https://github.com/login/oauth/access_token",
            data={"code": code}, headers={"Accept": "application/json"},
        )
        body = self._check(r).json()
        if "access_token" not in body:
            raise TokenRevoked(body.get("error_description", "authorization failed"))
        return TokenSet(body["access_token"], scopes=[s for s in body.get("scope", "").split(",") if s])

    def revoke(self, token: TokenSet) -> None:
        try:
            self.client.request("DELETE", f"{API}/applications/grant", json={"access_token": token.access_token})
        except httpx.HTTPError:
            pass

    # ---- fetch --------------------------------------------------------------------------
    @staticmethod
    def _check(r: httpx.Response) -> httpx.Response:
        if r.status_code == 401:
            raise TokenRevoked("GitHub rejected the token")
        if r.status_code in (403, 429) and (
            r.headers.get("x-ratelimit-remaining") == "0" or "retry-after" in r.headers
        ):
            raise RateLimited(float(r.headers.get("retry-after", "1")))
        if r.status_code in (410, 451):
            raise ProviderUnavailable(f"GitHub API returned {r.status_code}")
        if r.status_code >= 500:
            raise TransientError(f"GitHub API returned {r.status_code}")
        if r.status_code >= 400:
            raise TransientError(f"GitHub API returned {r.status_code}: {r.text[:120]}")
        return r

    def _get(self, token: TokenSet, url: str, **params) -> httpx.Response:
        try:
            r = self.client.get(
                url, params=params or None,
                headers={"Authorization": f"Bearer {token.access_token}", "Accept": "application/vnd.github+json"},
            )
        except httpx.TimeoutException as e:
            raise TransientError("timeout") from e
        except httpx.TransportError as e:
            raise ProviderUnavailable(str(e)) from e
        return self._check(r)

    def _paged(self, token: TokenSet, url: str) -> Iterable[dict]:
        next_url: str | None = url
        params: dict = {"per_page": 100}
        pages = 0
        while next_url and pages < 20:
            r = self._get(token, next_url, **params)
            yield from r.json()
            next_url, params = r.links.get("next", {}).get("url"), {}
            pages += 1

    def fetch(self, token: TokenSet, scopes: set[str]) -> Iterable[NormalizedRecord]:
        if token.expires_at and token.expires_at < utcnow():
            raise TokenExpired("token expired")
        me = self._get(token, f"{API}/user").json()
        yield NormalizedRecord("profile", str(me["id"]), {
            k: me.get(k) for k in ("login", "name", "bio", "location", "company", "created_at", "followers", "public_repos")
        })
        if "repo:public" in scopes:
            for repo in self._paged(token, f"{API}/user/repos"):
                if repo.get("private") or repo.get("fork"):
                    continue
                yield NormalizedRecord("repo", str(repo["id"]), {
                    "name": repo["name"], "description": repo.get("description") or "",
                    "language": repo.get("language"), "topics": repo.get("topics", []),
                    "stars": repo.get("stargazers_count", 0), "pushed_at": repo.get("pushed_at"),
                })
        if "user:follow:read" in scopes:
            for f in self._paged(token, f"{API}/user/following"):
                yield NormalizedRecord("following", str(f["id"]), {"login": f["login"]})
        if "read:org" in scopes:
            for org in self._paged(token, f"{API}/user/orgs"):
                yield NormalizedRecord("org", str(org["id"]), {"login": org["login"]})

    # ---- interpret ----------------------------------------------------------------------
    def interpret(self, records: list[NormalizedRecord], scopes: set[str]) -> Interpretation:
        from ...core.taxonomy import get_taxonomy

        tax = get_taxonomy()
        out = Interpretation()
        langs: Counter[str] = Counter()
        topics: Counter[str] = Counter()
        latest: dict[str, datetime] = {}
        repos = [r for r in records if r.record_type == "repo"]
        for r in records:
            d = r.data
            if r.record_type == "profile":
                out.external_id = d.get("login") or ""
                out.contacts.append(ContactRef("github", out.external_id, is_self=True))
                if d.get("bio"):
                    for cid, span in tax.extract(d["bio"]):
                        out.signals.append(Signal(tax.get(cid).dimension, cid, "inferred", 0.65, evidence={"from": "github bio", "matched_text": span}))
                if d.get("company"):
                    out.signals.append(Signal("profession", str(d["company"]).lstrip("@"), "inferred", 0.6, evidence={"from": "github profile company"}))
            elif r.record_type == "repo":
                when = _parse(d.get("pushed_at"))
                if d.get("language"):
                    langs[d["language"]] += 1
                    if when:
                        latest[d["language"]] = max(latest.get(d["language"], when), when)
                for t in d.get("topics", []):
                    topics[t.replace("-", " ")] += 1
                for cid, _ in tax.extract(d.get("description", "")):
                    topics[cid] += 1
                if d.get("stars", 0) >= 5 or len(repos) <= 6:
                    out.signals.append(Signal("project", d["name"], "verified", 1.0, weight=min(1.0, 0.5 + d.get("stars", 0) / 50),
                                              evidence={"from": "github repository", "repo": d["name"]}, observed_at=when))
            elif r.record_type == "following":
                out.contacts.append(ContactRef("github", d["login"]))
            elif r.record_type == "org":
                out.communities.append(f"github-org:{d['login']}")
        total = sum(langs.values()) or 1
        for lang, n in langs.items():
            skill = LANGUAGE_TO_SKILL.get(lang)
            if skill:
                share = n / total
                out.signals.append(Signal(
                    "skill", skill, "inferred", confidence=min(0.9, 0.45 + 0.5 * share + 0.03 * n), weight=min(1.0, 0.4 + share),
                    evidence={"from": "github repository languages", "repos": n, "of": total}, observed_at=latest.get(lang),
                ))
        for topic, n in topics.items():
            cid = topic if ":" in topic else tax.resolve(topic)
            if cid and tax.get(cid):
                out.signals.append(Signal(
                    tax.get(cid).dimension, cid, "inferred", confidence=min(0.85, 0.5 + 0.1 * n), weight=min(1.0, 0.4 + 0.15 * n),
                    evidence={"from": "github repository topics", "repos": n},
                ))
        return out


def _parse(ts: str | None) -> datetime | None:
    if not ts:
        return None
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00")).replace(tzinfo=None)
    except ValueError:
        return None
