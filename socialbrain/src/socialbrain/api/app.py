"""HTTP API. Thin: every route delegates to a service that enforces consent and writes audit."""

from __future__ import annotations

import json
import logging
import threading
from collections.abc import Iterator
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

from fastapi import Body, Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import db as dbmod
from .. import experiments, timing
from ..agents import missions as missions_mod
from ..agents.llm import get_llm
from ..config import get_settings
from ..core import places
from ..core.intents import INTENT_KINDS
from ..core.taxonomy import get_taxonomy, sensitive_categories
from ..identity import auth, known
from ..identity import service as identity
from ..integrations.base import ConnectorError
from ..integrations.service import CONNECTORS, IntegrationService
from ..intelligence.behavioral import interest_trends
from ..intelligence.trust import trust_scores
from ..introductions import cycle as intro_cycle
from ..introductions import followups, reveal
from ..introductions import service as intros
from ..learning import outcomes as learning
from ..matching.engine import Engine
from ..matching.explain import explain
from ..matching.narrow import narrow
from ..models import (
    ApprovalRequest,
    Attribute,
    Block,
    MemoryItem,
    Mission,
    Relationship,
    User,
    utcnow,
)
from ..privacy import audit, consent, credentials, dp, lifecycle
from ..privacy.keys import KeyService, get_kms
from ..safety import service as safety
from ..safety import verification
from ..search.service import search as run_search
from ..simulation import demo

# The demo seeds through a simulated GitHub; one log line per simulated request is noise.
logging.getLogger("httpx").setLevel(logging.WARNING)
log = logging.getLogger("socialprint")

# The web app: plain ES modules, no build step. Next to src/ in a checkout; the working directory
# when installed as a package (as on Vercel).
WEB_DIST = next((p for p in (Path(__file__).resolve().parents[3] / "web", Path.cwd() / "web") if (p / "index.html").exists()),
                Path(__file__).resolve().parents[3] / "web")
BENCH_FILE = Path(__file__).resolve().parents[3] / "docs" / "benchmarks" / "latest.json"


# ---- shared state -----------------------------------------------------------------------------
class EngineCache:
    """The matching engine is a read model built from the database. It is rebuilt lazily after
    any request that changed data, so reads between writes share one instance."""

    def __init__(self) -> None:
        self._engine: Engine | None = None
        self._model: learning.OutcomeModel | None = None
        self._community: dict | None = None
        self._planner: timing.Planner | None = None
        self._dirty = True
        self._lock = threading.Lock()

    def invalidate(self) -> None:
        self._dirty = True

    def get(self, db: Session) -> Engine:
        with self._lock:
            if self._engine is None or self._dirty:
                self._engine = Engine(db)
                self._model = learning.train(db, self._engine)
                self._community = self._release_community(db, self._engine)
                self._planner = None
                self._dirty = False
            return self._engine

    @staticmethod
    def _release_community(db: Session, engine: Engine) -> dict | None:
        """Noisy counts of the most common interests among members who opted in. Computed once
        per rebuild and reused, so reloading a page cannot average the noise away."""
        opted = consent.users_allowing(db, "feature:network_stats")
        if len(opted) < 20:  # never publish aggregates over a small group
            return None
        tax = get_taxonomy()
        leaves = {c.id: c for c in tax.leaves("interest")}
        # Individual interests are only meaningful under the noise for a large group; below that,
        # release the broad categories. Either way the label list is fixed in advance, so free
        # text never appears and which labels show does not depend on anyone's data.
        fine = len(opted) >= 500
        bucket_of = {cid: (cid if fine else c.parent) for cid, c in leaves.items()}
        buckets = sorted(set(bucket_of.values()))
        per_person = []
        for uid in sorted(opted):
            p = engine.profiles.get(uid)
            items = [it for it in (p.dim("interest").values() if p else []) if not it.pending and it.concept in bucket_of]
            per_person.append([bucket_of[it.concept] for it in sorted(items, key=lambda it: (-it.weight, it.concept))])
        noisy = dp.bounded_histogram(per_person, buckets, epsilon=1.0, max_per_person=3, min_count=10)
        top = sorted(noisy.items(), key=lambda t: (-t[1], t[0]))[:12]
        return {
            "epsilon": 1.0,
            "max_counted_per_member": 3,
            "members": len(opted) // 10 * 10,  # rounded down; the exact number is not published
            "granularity": "interest" if fine else "category",
            "top": [[tax.label(cid), v] for cid, v in top],
            "note": "Approximate counts with random noise added (differential privacy), among members who "
                    "opted in to network statistics. Each member counts toward at most three entries, "
                    "free-text interests are never shown, and the figures change only when the network's "
                    "data changes.",
        }

    def community(self, db: Session) -> dict | None:
        self.get(db)
        return self._community

    @property
    def model(self) -> learning.OutcomeModel | None:
        return self._model

    def planner(self, db: Session) -> timing.Planner:
        """Timing decisions for the current engine snapshot (clocks, life events, arrival rate)."""
        engine = self.get(db)
        with self._lock:
            if self._planner is None:
                model = self._model
                success = (lambda m: float(model.predict([learning.features_of(m)])[0])) if model is not None else None
                self._planner = timing.Planner(engine, timing.load_clocks(db), timing.arrival_rate(db), success=success,
                                               attempts=get_settings().max_intros_per_user_per_cycle)
            return self._planner


cache = EngineCache()


def get_db() -> Iterator[Session]:
    s = dbmod.new_session()
    try:
        yield s
        s.commit()
    except Exception:
        s.rollback()
        raise
    finally:
        s.close()


def current_user(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> User:
    token = authorization.removeprefix("Bearer ").strip()
    user = auth.user_for_token(db, token) if token else None
    if user is None:
        raise HTTPException(401, "sign in required")
    return user


def changed() -> None:
    cache.invalidate()


def person_card(p) -> dict:
    return {"id": p.id, "display_name": p.name, "headline": p.headline, "city": p.city, "is_synthetic": p.is_synthetic, **places.pin(p.city)}


# ---- request bodies ---------------------------------------------------------------------------
class Signup(BaseModel):
    email: str = Field(min_length=3, max_length=255)
    display_name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=200)
    adult: bool = False  # the person's own confirmation that they are 18 or older


class ReportIn(BaseModel):
    reason: str
    detail: str = Field(default="", max_length=2000)


class Login(BaseModel):
    email: str
    password: str


class ProfilePatch(BaseModel):
    display_name: str | None = Field(default=None, max_length=120)
    headline: str | None = Field(default=None, max_length=255)
    bio: str | None = Field(default=None, max_length=4000)
    city: str | None = Field(default=None, max_length=120)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    remote_ok: bool | None = None
    max_distance_km: float | None = Field(default=None, gt=0, le=20000)
    discoverable: bool | None = None


class AttributeIn(BaseModel):
    dimension: str
    text: str = Field(min_length=1, max_length=160)
    weight: float = Field(default=1.0, ge=0.1, le=1.0)
    visibility: str = "shareable"
    confirm_sensitive: bool = False  # required for anything from a special category


class IntentIn(BaseModel):
    kind: str
    description: str = Field(default="", max_length=600)
    seeking: list[str] = Field(default_factory=list, max_length=12)
    offering: list[str] = Field(default_factory=list, max_length=12)
    patience: str | None = None
    needed_by: datetime | None = None


class NeedClockIn(BaseModel):
    patience: str | None = None
    needed_by: datetime | None = None
    clear_date: bool = False


class LifeEventIn(BaseModel):
    kind: str
    note: str = Field(default="", max_length=200)
    starts_at: datetime | None = None
    ends_at: datetime | None = None


class FollowUpIn(BaseModel):
    in_touch: bool
    valuable: bool
    use_for_learning: bool | None = None


class ExperimentIn(BaseModel):
    key: str = Field(min_length=2, max_length=60, pattern=r"^[a-z0-9_\-]+$")
    arms: list[str] = Field(min_length=2, max_length=4)
    description: str = Field(default="", max_length=600)
    primary_metric: str = "mutual"
    baseline: float | None = Field(default=None, gt=0, lt=1)
    minimum_lift: float | None = Field(default=None, gt=-1, lt=1)


class ConnectIn(BaseModel):
    code: str | None = None
    scopes: list[str] | None = None
    allow_analysis: bool = True
    allow_storage: bool = True
    allow_sharing: bool = False
    retention_days: int | None = Field(default=None, ge=1, le=3650)


class PermissionsIn(BaseModel):
    allow_analysis: bool | None = None
    allow_storage: bool | None = None
    allow_sharing: bool | None = None
    retention_days: int | None = Field(default=None, ge=1, le=3650)


class FeedbackIn(BaseModel):
    conversed: bool = False
    met: bool = False
    collaborated: bool = False
    rating: int | None = Field(default=None, ge=1, le=5)
    note: str = Field(default="", max_length=1000)
    use_for_learning: bool | None = None


class CredentialIn(BaseModel):
    attribute_ids: list[str] = Field(min_length=1, max_length=40)


class PresentIn(BaseModel):
    credential: str
    disclose: list[str]


# ---- app --------------------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(_app: FastAPI):
    dbmod.get_engine()
    dbmod.create_all()
    from ..config import hosted

    if hosted() and get_settings().database_url.startswith("sqlite"):
        # Hosted without a database connected: give this instance its own demo world. Two worker
        # processes can start side by side on one instance, so only one builds it.
        import fcntl

        from ..simulation import demo

        lock_path = Path(get_settings().data_dir) / "seed.lock"
        lock_path.parent.mkdir(parents=True, exist_ok=True)
        with open(lock_path, "w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            with dbmod.session_scope() as s:
                result = demo.seed(s)
            fcntl.flock(lock, fcntl.LOCK_UN)
        log.info("demo world on this instance: %s", "built" if result.get("created") else "already there")
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="Social Print", version="0.1.0", lifespan=lifespan)
    app.add_middleware(GZipMiddleware, minimum_size=1024)  # the map files shrink to a third
    app.add_middleware(
        CORSMiddleware, allow_origins=[o for o in settings.cors_origins.split(",") if o], allow_methods=["*"], allow_headers=["*"],
    )

    def fail(status: int):
        async def handler(_req: Request, exc: Exception) -> JSONResponse:
            return JSONResponse({"detail": str(exc)}, status_code=status)
        return handler

    app.add_exception_handler(auth.AuthError, fail(400))
    app.add_exception_handler(consent.ConsentDenied, fail(403))
    app.add_exception_handler(intros.IntroError, fail(409))
    app.add_exception_handler(ConnectorError, fail(400))
    app.add_exception_handler(ValueError, fail(400))  # IdentityError and input problems

    async def needs_confirmation(_req: Request, exc: identity.NeedsConfirmation) -> JSONResponse:
        return JSONResponse({"detail": str(exc), "needs_confirmation": True, "label": exc.label, "categories": exc.categories}, status_code=409)

    app.add_exception_handler(identity.NeedsConfirmation, needs_confirmation)

    async def unexpected(req: Request, exc: Exception) -> JSONResponse:
        # One short line naming the error and where it came from, so hosted logs (which cut long
        # tracebacks off) still show the cause.
        import traceback

        frames = [f for f in traceback.extract_tb(exc.__traceback__) if "socialbrain" in f.filename] or traceback.extract_tb(exc.__traceback__)
        where = f"{Path(frames[-1].filename).name}:{frames[-1].lineno} in {frames[-1].name}" if frames else "?"
        log.error("%s %s failed: %s: %s (at %s)", req.method, req.url.path, type(exc).__name__, str(exc)[:300], where)
        return JSONResponse({"detail": "Something went wrong on our side. Try again in a moment."}, status_code=500)

    app.add_exception_handler(Exception, unexpected)

    # ---- meta and auth ------------------------------------------------------------------
    @app.get("/api/health")
    def health(db: Session = Depends(get_db)) -> dict:
        """Can this instance serve someone? In demo mode, walks the demo account through sign-in,
        the map, suggestions and introductions, then throws the session away."""
        checks: dict[str, str] = {}

        def step(name, fn):
            try:
                out = fn()
                checks[name] = "ok"
                return out
            except Exception as e:  # noqa: BLE001 - reported, not raised
                checks[name] = f"{type(e).__name__}: {str(e)[:160]}"
                return None

        step("places", lambda: places.pin("Livermore"))
        step("web", lambda: (WEB_DIST / "data" / "basemap.json").stat().st_size)
        if settings.demo_mode:
            token = step("sign_in", lambda: auth.login(db, demo.DEMO_EMAIL, demo.DEMO_PASSWORD))
            user = step("session", lambda: auth.user_for_token(db, token)) if token else None
            if user is not None:
                step("map", lambda: known.people(db, user))
                step("introductions", lambda: intros.inbox(db, user.id))
        db.rollback()
        return {"ok": all(v == "ok" for v in checks.values()), "checks": checks}

    @app.get("/api/meta")
    def meta() -> dict:
        tax = get_taxonomy()
        out = {
            "name": "Social Print", "version": app.version, "demo_mode": settings.demo_mode, "llm": get_llm().name,
            "connectors_live": settings.connectors_live,
            "intent_kinds": INTENT_KINDS, "availability_slots": identity.AVAILABILITY_SLOTS,
            "dimensions": ["interest", "music", "skill", "goal", "project", "profession", "availability", "perk"],
            "report_reasons": safety.REASONS, "id_check_required": settings.require_id_check,
            "statuses": {
                "verified": "Confirmed by a source you authorized or by a check Social Print ran.",
                "user_provided": "You told Social Print this yourself.",
                "inferred": "Social Print's interpretation of data you authorized. Not a fact until you confirm it.",
                "uncertain": "Weak or conflicting evidence. Shown to you, used with low weight.",
            },
            "consent_descriptions": consent.DESCRIPTIONS,
            "closeness": {k: v[0] for k, v in known.CLOSENESS.items()},
            "suggestions": {d: sorted(c.label for c in tax.leaves(d)) for d in ("interest", "music", "skill")},
        }
        if settings.demo_mode:
            out["demo_account"] = {"email": demo.DEMO_EMAIL, "password": demo.DEMO_PASSWORD}
        return out

    @app.post("/api/auth/signup")
    def signup(body: Signup, db: Session = Depends(get_db)) -> dict:
        if not body.adult:
            raise HTTPException(400, "Social Print is for adults. Confirm that you are 18 or older to join.")
        user = auth.create_user(db, body.email, body.display_name, body.password, adult=True)
        safety.screen(db, user, body.display_name)
        changed()
        return {"token": auth.issue_token(db, user.id), "user": identity.user_dict(user, private=True)}

    @app.post("/api/auth/login")
    def login(body: Login, db: Session = Depends(get_db)) -> dict:
        try:
            return {"token": auth.login(db, body.email, body.password)}
        except auth.AuthError as e:
            raise HTTPException(401, str(e)) from e

    @app.post("/api/auth/logout")
    def logout(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> dict:
        auth.logout(db, authorization.removeprefix("Bearer ").strip())
        return {"ok": True}

    # ---- my SocialBrain (Layer A: native identity) --------------------------------------
    @app.get("/api/me")
    def me(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        view = identity.get_profile_view(db, user)
        t = trust_scores(db, [user.id]).get(user.id)
        view["trust"] = {"score": t.score, "reasons": t.reasons} if t else None
        view["trends"] = interest_trends(db, user.id)
        return view

    @app.patch("/api/me")
    def patch_me(body: ProfilePatch, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        data = body.model_dump(exclude_unset=True)
        for k, v in data.items():
            if v is not None or k in ("lat", "lon"):
                setattr(user, k, v)
        db.flush()
        notices = safety.screen(db, user, data.get("headline") or "", shown=True) + safety.screen(db, user, data.get("bio") or "")
        proposed = []
        if data.get("bio") and consent.allowed(db, user.id, "feature:inference"):
            proposed = [identity.attribute_dict(a) for a in identity.infer_from_text(db, user.id, data["bio"])]
        audit.record(db, user.id, f"user:{user.id}", "profile.update", "", {"fields": sorted(data)})
        changed()
        return {"user": identity.user_dict(user, private=True), "proposed": proposed, "notices": notices}

    @app.post("/api/me/attributes")
    def add_attribute(body: AttributeIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        a = identity.add_attribute(db, user.id, body.dimension, body.text, weight=body.weight, visibility=body.visibility,
                                   confirm_sensitive=body.confirm_sensitive)
        if a.dimension == "perk":  # the one profile item kept in the member's own words
            safety.screen(db, user, body.text)
        changed()
        return identity.attribute_dict(a)

    @app.delete("/api/me/attributes/{attribute_id}")
    def delete_attribute(attribute_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        identity.remove_attribute(db, user.id, attribute_id)
        changed()
        return {"ok": True}

    @app.patch("/api/me/attributes/{attribute_id}")
    def attribute_visibility(attribute_id: str, visibility: str = Body(embed=True), user: User = Depends(current_user),
                             db: Session = Depends(get_db)) -> dict:
        a = identity.set_visibility(db, user.id, attribute_id, visibility)
        changed()
        return identity.attribute_dict(a)

    @app.post("/api/me/attributes/{attribute_id}/review")
    def review(attribute_id: str, accept: bool = Body(embed=True), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        a = identity.review_inference(db, user.id, attribute_id, accept)
        changed()
        return identity.attribute_dict(a)

    @app.post("/api/me/intents")
    def add_intent(body: IntentIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        i = identity.set_intent(db, user.id, body.kind, body.description, body.seeking, body.offering,
                                patience=body.patience, needed_by=_naive(body.needed_by))
        notices = safety.screen(db, user, body.description)
        if sensitive_categories(" ".join([body.description, *body.seeking, *body.offering])):
            notices.append("A need is matched on skills and interests only. To be matched on something personal, "
                           "add it under 'Things I choose to be matched on'.")
        changed()
        return {**identity.intent_dict(i), "notices": notices}

    @app.patch("/api/me/intents/{intent_id}")
    def need_clock(intent_id: str, body: NeedClockIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """How patient the member is about this need, and whether it has a date on it."""
        i = timing.set_need_clock(db, user.id, intent_id, patience=body.patience, needed_by=_naive(body.needed_by), clear_date=body.clear_date)
        changed()
        return identity.intent_dict(i)

    # ---- life events (stated by the member; they change when to introduce, never whom) ----
    @app.get("/api/me/life-events")
    def list_life_events(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        return {"events": timing.life_events(db, user.id), "kinds": timing.LIFE_EVENT_KINDS, "patience": timing.PATIENCE}

    @app.post("/api/me/life-events")
    def add_life_event(body: LifeEventIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        ev = timing.add_life_event(db, user.id, body.kind, note=body.note, starts_at=_naive(body.starts_at), ends_at=_naive(body.ends_at))
        changed()
        return timing.life_event_dict(ev)

    @app.delete("/api/me/life-events/{event_id}")
    def delete_life_event(event_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        timing.remove_life_event(db, user.id, event_id)
        changed()
        return {"ok": True}

    @app.delete("/api/me/intents/{intent_id}")
    def delete_intent(intent_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        identity.clear_intent(db, user.id, intent_id)
        changed()
        return {"ok": True}

    @app.post("/api/me/chat")
    def chat(message: str = Body(embed=True, max_length=2000), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        consent.require(db, user.id, "feature:inference")
        safety.screen(db, user, message)
        out = missions_mod.identity_chat(db, user, message)
        changed()
        return out

    # ---- memory (user-controlled) --------------------------------------------------------
    @app.get("/api/memory")
    def memory(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
        rows = db.scalars(select(MemoryItem).where(MemoryItem.user_id == user.id).order_by(MemoryItem.created_at.desc()))
        return [{"id": m.id, "kind": m.kind, "text": m.text, "source": m.source, "created_at": m.created_at.isoformat()} for m in rows]

    @app.post("/api/memory")
    def add_memory(text: str = Body(embed=True, min_length=1, max_length=1000), user: User = Depends(current_user),
                   db: Session = Depends(get_db)) -> dict:
        m = MemoryItem(user_id=user.id, kind="note", source="user")
        db.add(m)
        m.text = text.strip()
        db.flush()
        audit.record(db, user.id, f"user:{user.id}", "memory.add")
        return {"id": m.id}

    @app.delete("/api/memory/{memory_id}")
    def delete_memory(memory_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        m = db.get(MemoryItem, memory_id)
        if m is None or m.user_id != user.id:
            raise HTTPException(404, "not found")
        db.delete(m)
        audit.record(db, user.id, f"user:{user.id}", "memory.delete")
        return {"ok": True}

    # ---- connected sources (Layer B: optional enrichment) --------------------------------
    @app.get("/api/connectors")
    def connectors(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        svc = IntegrationService(db)
        return {"catalogue": svc.catalogue(), "accounts": svc.accounts(user), "health": svc.health(),
                "capabilities": svc.capability_report(user), "live": settings.connectors_live}

    @app.post("/api/connectors/{provider}/connect")
    def connect(provider: str, body: ConnectIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        svc = IntegrationService(db)
        code = body.code
        if not code:
            if settings.connectors_live:
                raise HTTPException(400, "an authorization code from the provider is required")
            if provider != "github":
                raise HTTPException(400, f"{provider} is connected by importing your export file")
            code = demo.register_sample_persona(user.id)  # simulated consent screen, bundled sample account
        svc.connect_api(user, provider, code, scopes=body.scopes, allow_analysis=body.allow_analysis, allow_storage=body.allow_storage,
                        allow_sharing=body.allow_sharing, retention_days=body.retention_days)
        report = svc.sync(user, provider)
        changed()
        return {"report": report.as_dict(), "simulated": not settings.connectors_live}

    @app.post("/api/connectors/{provider}/import")
    async def import_export(provider: str, request: Request, filename: str = Query(default="export.zip", max_length=200),
                            sample: bool = False, allow_sharing: bool = False, user: User = Depends(current_user),
                            db: Session = Depends(get_db)) -> dict:
        if provider not in CONNECTORS:
            raise HTTPException(404, "unknown source")
        if sample:
            files = demo.sample_export(provider)
        else:
            raw = await request.body()
            if not raw:
                raise HTTPException(400, "no file received")
            if len(raw) > 60 * 1024 * 1024:
                raise HTTPException(413, "file is too large (60 MB limit)")
            files = {Path(filename).name: raw}
        report = IntegrationService(db).import_export(user, provider, files, allow_sharing=allow_sharing)
        changed()
        return {"report": report.as_dict(), "sample": sample}

    @app.post("/api/connectors/{provider}/sync")
    def sync(provider: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        report = IntegrationService(db).sync(user, provider)
        changed()
        return {"report": report.as_dict()}

    @app.patch("/api/connectors/{provider}")
    def permissions(provider: str, body: PermissionsIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        IntegrationService(db).set_permissions(user, provider, **body.model_dump())
        changed()
        return {"ok": True}

    @app.delete("/api/connectors/{provider}")
    def disconnect(provider: str, delete_data: bool = True, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        out = IntegrationService(db).disconnect(user, provider, delete_data=delete_data)
        changed()
        return out

    # ---- matches -------------------------------------------------------------------------
    @app.get("/api/matches")
    def matches(k: int = Query(default=10, ge=1, le=30), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        consent.require(db, user.id, "feature:matching")
        engine = cache.get(db)
        if user.id not in engine.profiles:
            return {"matches": [], "note": "Your profile is not in the matching pool yet."}
        found = engine.recommend(user.id, k=max(k * 3, 30))
        model = cache.model
        found = learning.rerank(found, model)[:k]
        planner = cache.planner(db)
        audit.record(db, user.id, "agent:matching", "matches.compute", "", {"count": len(found)})
        me_profile = engine.profiles[user.id]
        hint = None
        if not me_profile.intents:
            hint = "Add at least one intent: matching is built around what you are looking for."
        elif sum(len(v) for v in me_profile.items.values()) < 4:
            hint = "Your profile is thin. Add interests and skills, or connect a source, for better matches."
        return {
            "matches": [{"person": person_card(engine.profiles[m.b]), "score": round(m.score, 3), "explanation": explain(engine, m, user.id),
                         "timing": planner.decide(m).view(m, user.id)} for m in found],
            "ranking": "engine + learned from consented outcomes" if model else "engine",
            "hint": hint,
        }

    @app.get("/api/matches/narrowing")
    def narrowing(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """The search as counts: everyone, who answers, who is in reach, who it is worth it to."""
        consent.require(db, user.id, "feature:matching")
        out = narrow(cache.get(db), user.id)
        audit.record(db, user.id, "agent:matching", "matches.narrowing", "", {"scored": out["scored"]})
        return out

    @app.post("/api/matches/{candidate_id}/introduce")
    def introduce(candidate_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """Asking for an introduction is the user's own decision, so no agent approval step."""
        consent.require(db, user.id, "feature:matching")
        engine = cache.get(db)
        if candidate_id not in engine.profiles or user.id not in engine.profiles:
            raise HTTPException(404, "person not available")
        if not engine.eligible(engine.profiles[user.id], engine.profiles[candidate_id]):
            raise HTTPException(409, "an introduction with this person is not possible")
        intro = intros.propose(db, engine, engine.score_pair(user.id, candidate_id), origin="recommendation", requested_by=user.id,
                               actor=f"user:{user.id}")
        changed()
        return intros.view_for(db, intro, user.id) or {}

    @app.get("/api/people/{person_id}")
    def person(person_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        engine = cache.get(db)
        p = engine.profiles.get(person_id)
        if p is None or not p.matchable or engine.graph.blocked(user.id, person_id):
            raise HTTPException(404, "person not available")
        # a profile opens in stages: nothing to browse before both said yes, then the slice that
        # relates to why these two were introduced, then everything once both have opened up
        out = {"person": person_card(p), "profile": reveal.profile_for(db, user.id, person_id)}
        if user.id in engine.profiles and person_id != user.id:
            m = engine.score_pair(user.id, person_id)
            out["explanation"] = explain(engine, m, user.id)
            if consent.allowed(db, user.id, "feature:path_discovery"):
                out["paths"] = [
                    {"via": [person_card(engine.profiles[b]) for b in path.bridges if b in engine.profiles], "strength": round(path.strength, 2), "hops": path.hops}
                    for path in engine.graph.introduction_paths(user.id, person_id)
                ]
        audit.record(db, person_id, f"user:{user.id}", "profile.view", out["profile"]["stage"])
        return out

    @app.post("/api/people/{person_id}/open")
    def open_profile(person_id: str, open: bool = Body(embed=True, default=True), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """Offer your full profile to someone you are connected with; it opens when they do the same."""
        return reveal.open_up(db, user.id, person_id, open)

    @app.post("/api/people/{person_id}/block")
    def block(person_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        if person_id == user.id or db.get(User, person_id) is None:
            raise HTTPException(404, "person not found")
        if not db.scalar(select(Block.id).where(Block.user_id == user.id, Block.blocked_id == person_id)):
            db.add(Block(user_id=user.id, blocked_id=person_id))
            audit.record(db, user.id, f"user:{user.id}", "block.add")
        changed()
        return {"ok": True}

    @app.post("/api/people/{person_id}/report")
    def report_person(person_id: str, body: ReportIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """Private to the reporter. Separates the two for good; serious reasons pause the other account."""
        safety.report(db, user.id, person_id, body.reason, body.detail)
        changed()
        return {"ok": True, "message": "Thank you. You will not be matched with this person again, and they are not told about this."}

    # ---- your map ----------------------------------------------------------------------------
    @app.get("/api/map")
    def my_map(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """Everything the map draws: where you are based, the people you are connected to, and the
        people waiting for your answer. Every place is a city's middle, never where anyone lives."""
        people = known.people(db, user)
        waiting = [v for v in intros.inbox(db, user.id) if v["state"] == "awaiting_you"]
        placed = [e["person"] for e in people if e["person"]["lat"] is not None]
        return {
            "home": {"city": user.city, **places.pin(user.city)},
            "people": people,
            "ties": known.ties_among(db, user, {e["person"]["id"] for e in people}),
            "waiting": waiting,
            "reach": {"people": len(people), "cities": len({p["city"] for p in placed}),
                      "countries": sorted({p["country"] for p in placed if p["country"]})},
        }

    # ---- people you already know ------------------------------------------------------------
    @app.get("/api/known")
    def known_people(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
        """Everyone you are tied to, with your own closeness level (never theirs for you)."""
        return known.people(db, user)

    @app.post("/api/known/invite")
    def known_invite(level: str = Body(embed=True, default="friend"), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """A one-time code to hand to someone you know. Entering it is their agreement that you know each other."""
        return {"code": known.create_invite(db, user, level), "expires_in_days": known.INVITE_DAYS}

    @app.post("/api/known/accept")
    def known_accept(code: str = Body(embed=True, min_length=6, max_length=20), level: str = Body(embed=True, default="friend"),
                     user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        known.accept_invite(db, user, code, level)
        changed()
        return {"ok": True, "people": known.people(db, user)}

    @app.put("/api/known/{person_id}")
    def known_level(person_id: str, level: str = Body(embed=True), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """How close you are. Only you see your level; the tie counts at the lower of the two."""
        known.set_closeness(db, user, person_id, level)
        changed()
        return {"ok": True}

    @app.delete("/api/known/{person_id}")
    def known_remove(person_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        known.remove(db, user, person_id)
        changed()
        return {"ok": True}

    # ---- identity check (real person, adult, one account) ---------------------------------
    @app.post("/api/safety/verify/start")
    def verify_start(user: User = Depends(current_user)) -> dict:
        return verification.get_verifier().start(user.id)

    @app.post("/api/safety/verify/finish")
    def verify_finish(session: str = Body(embed=True, max_length=400), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        check = verification.get_verifier().result(session)
        if check is None:
            raise HTTPException(400, "the check did not complete")
        try:
            verification.apply(db, user, check)
        except safety.SafetyError:
            db.commit()  # a failed check has consequences (a hold) that must be kept
            changed()
            raise
        changed()
        return {"user": identity.user_dict(user, private=True)}

    # ---- missions and approvals ------------------------------------------------------------
    @app.post("/api/missions")
    def run_mission(text: str = Body(embed=True, min_length=3, max_length=600), user: User = Depends(current_user),
                    db: Session = Depends(get_db)) -> dict:
        if safety.screen(db, user, text):
            changed()
        m = missions_mod.MissionRunner(db, user, cache.get(db)).run(text)
        return missions_mod.mission_dict(db, m)

    @app.get("/api/missions")
    def list_missions(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
        rows = db.scalars(select(Mission).where(Mission.user_id == user.id).order_by(Mission.created_at.desc()).limit(30))
        return [missions_mod.mission_dict(db, m, with_trace=False) for m in rows]

    @app.get("/api/missions/{mission_id}")
    def get_mission(mission_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        m = db.get(Mission, mission_id)
        if m is None or m.user_id != user.id:
            raise HTTPException(404, "mission not found")
        return missions_mod.mission_dict(db, m)

    @app.get("/api/agents")
    def agents(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
        orch = missions_mod.MissionRunner(db, user, cache.get(db)).orch
        return [
            {"name": name, "role": role, "tools": [
                {"name": t, "description": orch.tools[t].description, "requires": list(orch.tools[t].scopes), "needs_your_approval": orch.tools[t].external}
                for t in sorted(orch.allow.get(name, ()))
            ]}
            for name, role in missions_mod.AGENTS.items()
        ]

    @app.get("/api/approvals")
    def approvals(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
        rows = db.scalars(select(ApprovalRequest).where(ApprovalRequest.user_id == user.id, ApprovalRequest.status == "pending")
                          .order_by(ApprovalRequest.created_at.desc()))
        return [{"id": a.id, "agent": a.agent, "action": a.action, "summary": a.summary, "mission_id": a.mission_id,
                 "created_at": a.created_at.isoformat()} for a in rows]

    @app.post("/api/approvals/{approval_id}")
    def decide(approval_id: str, approve: bool = Body(embed=True), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        out = missions_mod.decide_approval(db, user, approval_id, approve, cache.get(db))
        changed()
        return out

    # ---- introductions ---------------------------------------------------------------------
    @app.get("/api/introductions")
    def introductions(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
        intros.expire_stale(db)
        return intros.inbox(db, user.id)

    @app.post("/api/introductions/{intro_id}/respond")
    def respond(intro_id: str, accept: bool = Body(embed=True), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        intro = intros.respond(db, user.id, intro_id, accept)
        changed()
        return intros.view_for(db, intro, user.id) or {"id": intro_id, "state": "you_declined"}

    @app.post("/api/introductions/{intro_id}/feedback")
    def feedback(intro_id: str, body: FeedbackIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        intros.record_outcome(db, user.id, intro_id, **body.model_dump())
        changed()
        return {"ok": True}

    # ---- long-term follow-ups ----------------------------------------------------------------
    @app.get("/api/follow-ups")
    def follow_ups(user: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
        return followups.due(db, user.id)

    @app.post("/api/follow-ups/{followup_id}")
    def answer_follow_up(followup_id: str, body: FollowUpIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        followups.answer(db, user.id, followup_id, **body.model_dump())
        changed()
        return {"ok": True}

    @app.delete("/api/follow-ups/{followup_id}")
    def skip_follow_up(followup_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        followups.skip(db, user.id, followup_id)
        return {"ok": True}

    # ---- graph, search, insights -----------------------------------------------------------
    @app.get("/api/graph")
    def graph(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        engine = cache.get(db)
        ego = engine.graph.ego(user.id)
        for n in ego["nodes"]:
            p = engine.profiles.get(n["id"])
            if p is not None:
                n["label"] = p.name
        out = {"ego": ego, "path_discovery": consent.allowed(db, user.id, "feature:path_discovery")}
        stats = cache.community(db)
        if stats is not None:
            out["community_interests"] = stats
        return out

    @app.get("/api/search")
    def search(q: str = Query(min_length=2, max_length=300), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        return run_search(db, user, q, cache.get(db))

    @app.get("/api/insights")
    def insights(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        engine = cache.get(db)
        me_p = engine.profiles.get(user.id)
        radar = []
        if me_p is not None and consent.allowed(db, user.id, "feature:matching"):
            # Opportunity radar: people whose stated needs the user's skills cover.
            for m in engine.recommend(user.id, k=40):
                cover = m.ba.features.get("skill_complement", 0.0)
                if cover >= 0.5:
                    radar.append({"person": person_card(engine.profiles[m.b]), "they_need_what_you_offer": round(cover, 2),
                                  "headline": explain(engine, m, user.id)["headline"]})
            radar = radar[:5]
        model = cache.model
        return {
            "opportunity_radar": radar,
            "funnel": intros.funnel(db) if settings.demo_mode else None,
            "learning": model.describe() if model else {"examples": len(learning.training_rows(db, engine)[0]), "note": f"Not enough consented outcomes yet (needs {learning.MIN_ROWS})."},
            "network": engine.graph.stats() if settings.demo_mode else None,
        }

    # ---- privacy centre --------------------------------------------------------------------
    @app.get("/api/privacy/consent")
    def get_consent(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        consent.ensure_defaults(db, user.id)
        return consent.all_scopes(db, user.id)

    @app.put("/api/privacy/consent")
    def put_consent(scope: str = Body(embed=True), granted: bool = Body(embed=True), user: User = Depends(current_user),
                    db: Session = Depends(get_db)) -> dict:
        if scope not in consent.DEFAULTS and not scope.startswith("source:"):
            raise HTTPException(400, "unknown permission")
        consent.set_scope(db, user.id, scope, granted)
        if scope == "feature:path_discovery":
            for r in db.scalars(select(Relationship).where((Relationship.user_a == user.id) | (Relationship.user_b == user.id))):
                if r.user_a == user.id:
                    r.a_allows_path = granted
                else:
                    r.b_allows_path = granted
        changed()
        return consent.all_scopes(db, user.id)

    @app.get("/api/privacy/audit")
    def audit_log(limit: int = Query(default=100, ge=1, le=500), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        rows = audit.history(db, user.id, limit=limit)
        ok, broken_at = audit.verify_chain(db)
        return {"chain_intact": ok, "broken_at": broken_at,
                "events": [{"seq": e.seq, "at": e.ts.isoformat(), "actor": _actor(e.actor, user.id), "action": e.action, "resource": e.resource,
                            "detail": e.detail} for e in rows]}

    @app.get("/api/privacy/export")
    def export(user: User = Depends(current_user), db: Session = Depends(get_db)) -> JSONResponse:
        data = lifecycle.export_user_data(db, user)
        return JSONResponse(data, headers={"content-disposition": 'attachment; filename="socialbrain-export.json"'})

    @app.post("/api/privacy/rotate-key")
    def rotate_key(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        version = KeyService(db).rotate_user_key(user.id)
        audit.record(db, user.id, f"user:{user.id}", "key.rotate", "", {"version": version})
        return {"key_version": version}

    @app.delete("/api/privacy/account")
    def delete_account(confirm_email: str = Body(embed=True), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        if confirm_email.strip().lower() != user.email:
            raise HTTPException(400, "type your account email to confirm deletion")
        out = lifecycle.delete_account(db, user)
        changed()
        return out

    # ---- portable identity -------------------------------------------------------------------
    @app.post("/api/credentials/issue")
    def issue_credential(body: CredentialIn, user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        claims: dict[str, object] = {}
        for a in db.scalars(select(Attribute).where(Attribute.user_id == user.id, Attribute.id.in_(body.attribute_ids))):
            if a.review in ("pending", "rejected"):
                raise HTTPException(400, f"'{a.label}' is an unconfirmed inference and cannot be put in a credential")
            # The epistemic status travels with the claim: SocialBrain attests what it knows, not more.
            claims[f"{a.dimension}:{a.label}"] = {"status": a.status, "source": a.source}
        if not claims:
            raise HTTPException(400, "no eligible profile items selected")
        signer = get_kms().issuer_signer()
        subject = "urn:socialbrain:member:" + user.id
        cred = credentials.issue(signer, subject, claims)
        audit.record(db, user.id, f"user:{user.id}", "credential.issue", "", {"claims": len(claims)})
        return {"credential": cred, "issuer": credentials.did_key(signer.public_bytes()), "claims": credentials.claim_names(cred),
                "format": "SD-JWT (selective disclosure), EdDSA, issuer identified by did:key"}

    @app.post("/api/credentials/present")
    def present_credential(body: PresentIn, _user: User = Depends(current_user)) -> dict:
        return {"presentation": credentials.present(body.credential, body.disclose)}

    @app.post("/api/credentials/verify")
    def verify_credential(presentation: str = Body(embed=True)) -> dict:
        """Public: a third party checks a presentation without an account and without a lookup."""
        out = credentials.verify(presentation)
        out["trusted_issuer"] = out["issuer"] == credentials.did_key(get_kms().issuer_signer().public_bytes())
        return out

    # ---- demo controls (local prototype only) ------------------------------------------------
    def demo_only() -> None:
        if not settings.demo_mode:
            raise HTTPException(404, "not found")

    @app.post("/api/demo/simulate-responses", dependencies=[Depends(demo_only)])
    def simulate(user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        out = demo.simulate_responses(db, cache.get(db), user.id)
        changed()
        return out

    # The operator's controls. In this prototype they sit behind demo mode; a real deployment
    # puts them behind staff authentication, not member accounts.
    @app.post("/api/demo/cycle", dependencies=[Depends(demo_only)])
    def run_cycle(experiment: str | None = Body(default=None, embed=True), dry_run: bool = Body(default=False, embed=True),
                  _user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """Run the weekly cycle now: timing, exploration and (optionally) an experiment."""
        out = intro_cycle.run_cycle(db, cache.get(db), model=cache.model, experiment_key=experiment, dry_run=dry_run)
        if not dry_run:
            changed()
        out.pop("introductions")
        return out

    @app.post("/api/demo/advance-follow-ups", dependencies=[Depends(demo_only)])
    def advance_follow_ups(stage: str = Body(default="1w", embed=True), user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        """Demo shortcut: make this member's follow-ups of one stage due now instead of in a week or a month."""
        from ..models import FollowUp

        n = 0
        for f in db.scalars(select(FollowUp).where(FollowUp.user_id == user.id, FollowUp.stage == stage, FollowUp.answered_at.is_(None))):
            f.due_at = utcnow()
            n += 1
        return {"due_now": n}

    @app.get("/api/demo/experiments", dependencies=[Depends(demo_only)])
    def list_experiments(_user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        return {"experiments": experiments.list_experiments(db), "arms": intro_cycle.ARMS, "metrics": experiments.METRICS}

    @app.post("/api/demo/experiments", dependencies=[Depends(demo_only)])
    def create_experiment(body: ExperimentIn, _user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        unknown = [a for a in body.arms if a not in intro_cycle.ARMS]
        if unknown:
            raise HTTPException(400, f"unknown arm: {', '.join(unknown)}")
        exp = experiments.create(db, body.key, body.arms, description=body.description, primary_metric=body.primary_metric,
                                 baseline=body.baseline, minimum_lift=body.minimum_lift)
        return experiments.experiment_dict(exp)

    @app.get("/api/demo/experiments/{key}", dependencies=[Depends(demo_only)])
    def experiment_results(key: str, metric: str | None = None, _user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        return experiments.results(db, key, metric=metric)

    @app.post("/api/demo/experiments/{key}/stop", dependencies=[Depends(demo_only)])
    def stop_experiment(key: str, _user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        return experiments.experiment_dict(experiments.stop(db, key))

    # ---- safety review (operator; exposed here only in demo mode) ------------------------------
    @app.get("/api/demo/safety/queue", dependencies=[Depends(demo_only)])
    def safety_queue(_: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        return safety.queue(db)

    @app.post("/api/demo/safety/accounts/{user_id}/{action}", dependencies=[Depends(demo_only)])
    def safety_decide(user_id: str, action: str, _: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        target = db.get(User, user_id)
        if target is None or action not in ("release", "remove"):
            raise HTTPException(404, "not found")
        if action == "release":
            safety.release(db, target)
        else:
            safety.remove(db, target)
        changed()
        return {"ok": True}

    @app.post("/api/demo/provider/{provider}/shutdown", dependencies=[Depends(demo_only)])
    def provider_shutdown(provider: str, _user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        if provider not in CONNECTORS:
            raise HTTPException(404, "unknown source")
        out = IntegrationService(db).provider_shutdown(provider, "Simulated: the provider withdrew API access.")
        changed()
        return out

    @app.post("/api/demo/provider/{provider}/restore", dependencies=[Depends(demo_only)])
    def provider_restore(provider: str, _user: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
        if provider not in CONNECTORS:
            raise HTTPException(404, "unknown source")
        IntegrationService(db).provider_restore(provider)
        changed()
        return {"ok": True}

    @app.get("/api/benchmark")
    def benchmark() -> dict:
        if BENCH_FILE.exists():
            return json.loads(BENCH_FILE.read_text())
        return {"available": False, "note": "Run `socialbrain benchmark --save` to produce results."}

    @app.get("/api/health")
    def health(db: Session = Depends(get_db)) -> dict:
        db.execute(select(1))
        return {"status": "ok", "time": utcnow().isoformat()}

    # ---- web app (built assets) ----------------------------------------------------------------
    if WEB_DIST.exists():
        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            target = (WEB_DIST / path).resolve()
            if path.startswith("api/"):
                raise HTTPException(404, "not found")
            if path and target.is_file() and WEB_DIST.resolve() in target.parents:
                return FileResponse(target, headers={"cache-control": "no-cache"})
            return FileResponse(WEB_DIST / "index.html", headers={"cache-control": "no-cache"})

    return app


def _naive(dt: datetime | None) -> datetime | None:
    """Times are stored as naive UTC; accept either form from clients."""
    if dt is None or dt.tzinfo is None:
        return dt
    from datetime import UTC

    return dt.astimezone(UTC).replace(tzinfo=None)


def _actor(actor: str, me: str) -> str:
    """Audit entries shown to a user never reveal which other member looked at something."""
    if actor == f"user:{me}":
        return "you"
    if actor.startswith("user:"):
        return "another member"
    return actor


app = create_app()
