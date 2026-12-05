import { html, render, useState, useEffect, auth, get, post, Toasts } from "/lib.js";
import { Login, Logo, Me, Sources, Matches } from "/pages-a.js";
import { Missions, Introductions, Network, Search, Privacy, Evidence } from "/pages-b.js";
import { MapPage } from "/map.js";

const PAGES = [
  ["map", "Map", MapPage], ["me", "My SocialBrain", Me], ["sources", "Sources", Sources], ["matches", "Matches", Matches], ["missions", "Missions", Missions],
  ["introductions", "Introductions", Introductions], ["network", "Network", Network], ["search", "Search", Search], ["privacy", "Privacy", Privacy], ["evidence", "Evidence", Evidence],
];
const route = () => (location.hash.replace(/^#\/?/, "") || "map").split("?")[0];

function App() {
  const [meta, setMeta] = useState(null);
  const [signedIn, setSignedIn] = useState(!!auth.token);
  const [page, setPage] = useState(route());
  const [waiting, setWaiting] = useState(0);
  const [failed, setFailed] = useState("");
  const refreshCounts = () => signedIn && get("/introductions").then((l) => setWaiting(l.filter((i) => i.state === "awaiting_you").length)).catch(() => {});
  useEffect(() => { get("/meta").then(setMeta).catch((e) => setFailed(e.message)); }, []);
  useEffect(() => { const h = () => { setPage(route()); refreshCounts(); }; addEventListener("hashchange", h); return () => removeEventListener("hashchange", h); }, [signedIn]);
  useEffect(() => { auth.onUnauthorized(() => setSignedIn(false)); refreshCounts(); }, [signedIn]);
  const signOut = async () => { try { await post("/auth/logout"); } catch (_) { /* already signed out */ } auth.set(""); setSignedIn(false); location.hash = "#/map"; };

  if (failed) return html`<div class="login"><div class="error">Cannot reach the SocialBrain server: ${failed}</div></div>`;
  if (!meta) return html`<div class="empty">Loading…</div>`;
  if (!signedIn) return html`<${Login} meta=${meta} onDone=${() => setSignedIn(true)} /><${Toasts} />`;
  const current = PAGES.find((p) => p[0] === page) || PAGES[0];
  const Page = current[2];
  return html`<div class="shell">
    <aside class="side"><div class="brand"><${Logo} /> SocialBrain</div>
      <nav class="nav" aria-label="Main">${PAGES.map(([id, label]) => html`<a href=${"#/" + id} class=${id === current[0] ? "active" : ""} aria-current=${id === current[0] ? "page" : null}>${label}
        ${id === "introductions" && waiting ? html`<span class="count" aria-label=${`${waiting} waiting for you`}>${waiting}</span>` : null}</a>`)}</nav>
      <div class="side-foot"><button class="small" onClick=${signOut}>Sign out</button><div class="muted" style="margin-top:8px"><small>${meta.llm === "offline-rules" ? "Running fully offline" : "Language model: " + meta.llm}</small></div></div></aside>
    <main class="main">
      ${meta.demo_mode ? html`<div class="banner"><b>Local demo with synthetic data.</b> Every other member here is fabricated. No real person's data is used.</div>` : null}
      <${Page} key=${current[0]} meta=${meta} onChange=${refreshCounts} onSignOut=${() => { auth.set(""); setSignedIn(false); }} />
    </main><${Toasts} /></div>`;
}
render(html`<${App} />`, document.getElementById("app"));
