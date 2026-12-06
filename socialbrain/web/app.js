// The app shell: five tabs, like any social app. Map is home. Everything older and more detailed
// lives behind You → Settings, one tap away but out of the way.
import { html, render, useState, useEffect, auth, api, get, post, Toasts } from "/lib.js";
import { Me, Sources } from "/pages-a.js";
import { Missions, Introductions, Network, Search, Privacy, Evidence } from "/pages-b.js";
import { MapPage } from "/map.js";
import { PeoplePage, AskPage, ActivityPage, YouPage } from "/social.js";
import { Icon, SheetHost } from "/ui.js";
import { markSVG } from "/mark.js";

const TABS = [["map", "Map", Icon.map], ["people", "People", Icon.people], ["ask", "Ask", Icon.spark], ["activity", "Activity", Icon.bell], ["you", "You", Icon.user]];
const MORE = {
  me: ["Your full profile", Me], sources: ["Connected accounts", Sources], missions: ["Past asks", Missions], introductions: ["All introductions", Introductions],
  network: ["Your network", Network], search: ["Search", Search], privacy: ["Privacy", Privacy], evidence: ["How well it works", Evidence],
};
const route = () => {
  const parts = location.hash.replace(/^#\/?/, "").split("?")[0].split("/");
  if (parts[0] === "more" && MORE[parts[1]]) return { tab: "you", more: parts[1] };
  return { tab: TABS.some((t) => t[0] === parts[0]) ? parts[0] : "map", more: null };
};

// The logo: a print in a red stamp ring.
export const Orb = ({ size = 56 }) => html`<span class="orb" style=${`width:${size}px;height:${size}px`} aria-hidden="true"
  dangerouslySetInnerHTML=${{ __html: markSVG("Social Print", { size: Math.round(size * 0.72) }) }}></span>`;

function Welcome({ meta, onDone }) {
  const [mode, setMode] = useState(null);
  const [f, setF] = useState({ email: "", password: "", display_name: "", adult: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const up = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const go = async (e, creds) => {
    if (e) e.preventDefault();
    setBusy(true); setErr("");
    try {
      const r = await api("POST", mode === "signup" && !creds ? "/auth/signup" : "/auth/login", creds || f);
      auth.set(r.token); onDone();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return html`<div class="welcome">
    <div class="welcome-card">
      <${Orb} size=${72} />
      <h1>Social <b>Print</b></h1>
      <p>Everyone leaves a print. Meet the people whose prints fit yours.</p>
      ${meta && meta.demo_account ? html`<button class="btn-primary wide big" disabled=${busy} onClick=${() => go(null, meta.demo_account)}>Enter the demo</button>
        <p class="fine">A made-up world. Everyone in it is fictional.</p>` : null}
      ${!mode ? html`<button class="btn-quiet wide" onClick=${() => setMode("login")}>Sign in with email</button>` : html`
        <form class="welcome-form" onSubmit=${go}>
          ${err ? html`<div class="error" role="alert">${err}</div>` : null}
          ${mode === "signup" ? html`<input aria-label="Name" placeholder="Your name" required value=${f.display_name} onInput=${up("display_name")} />` : null}
          <input aria-label="Email" type="email" placeholder="Email" required autocomplete="username" value=${f.email} onInput=${up("email")} />
          <input aria-label="Password" type="password" placeholder="Password" required minlength="8" autocomplete=${mode === "login" ? "current-password" : "new-password"} value=${f.password} onInput=${up("password")} />
          ${mode === "signup" ? html`<label class="check"><input type="checkbox" required checked=${f.adult} onChange=${up("adult")} /> I am 18 or older</label>` : null}
          <button class="btn-primary wide" disabled=${busy}>${mode === "login" ? "Sign in" : "Create account"}</button>
          <button type="button" class="btn-quiet wide" onClick=${() => { setMode(mode === "login" ? "signup" : "login"); setErr(""); }}>${mode === "login" ? "New here? Create an account" : "I already have an account"}</button>
        </form>`}
    </div></div>`;
}

function App() {
  const [meta, setMeta] = useState(null);
  const [signedIn, setSignedIn] = useState(!!auth.token);
  const [r, setR] = useState(route());
  const [waiting, setWaiting] = useState(0);
  const [failed, setFailed] = useState("");
  const counts = () => signedIn && get("/introductions").then((l) => setWaiting(l.filter((i) => i.state === "awaiting_you").length)).catch(() => {});
  useEffect(() => { get("/meta").then(setMeta).catch((e) => setFailed(e.message)); }, []);
  useEffect(() => { const h = () => { setR(route()); counts(); scrollTo(0, 0); }; addEventListener("hashchange", h); return () => removeEventListener("hashchange", h); }, [signedIn]);
  useEffect(() => { auth.onUnauthorized(() => setSignedIn(false)); counts(); }, [signedIn]);
  const signOut = async () => { try { await post("/auth/logout"); } catch (_) { /* already signed out */ } auth.set(""); setSignedIn(false); location.hash = "#/map"; };

  if (failed) return html`<div class="welcome"><div class="welcome-card"><h1>Can't reach Social Print</h1><p>${failed}</p><p class="fine">Check your connection and try again.</p></div></div>`;
  if (!meta) return html`<div class="welcome"><${Orb} size=${56} /></div>`;
  if (!signedIn) return html`<${Welcome} meta=${meta} onDone=${() => setSignedIn(true)} /><${Toasts} />`;

  let page;
  if (r.more) {
    const [title, Page] = MORE[r.more];
    page = html`<div class="screen legacy"><header class="legacy-head"><a class="icon-btn" href="#/you" aria-label="Back"><${Icon.back} /></a><h1>${title}</h1></header>
      <div class="legacy-body"><${Page} key=${r.more} meta=${meta} onChange=${counts} onSignOut=${() => { auth.set(""); setSignedIn(false); }} /></div></div>`;
  } else if (r.tab === "people") page = html`<${PeoplePage} />`;
  else if (r.tab === "ask") page = html`<${AskPage} />`;
  else if (r.tab === "activity") page = html`<${ActivityPage} meta=${meta} onChange=${counts} />`;
  else if (r.tab === "you") page = html`<${YouPage} meta=${meta} onSignOut=${signOut} />`;
  else page = html`<${MapPage} />`;

  return html`<div class=${"app" + (r.tab === "map" && !r.more ? " on-map" : "")}>
    <nav class="tabbar" aria-label="Main">
      <span class="rail-logo"><${Orb} size=${34} /></span>
      ${TABS.map(([id, label, I]) => html`<a href=${"#/" + id} class=${"tab" + (id === "ask" ? " tab-ask" : "") + (r.tab === id ? " on" : "")} aria-current=${r.tab === id ? "page" : null}>
        <span class="tab-ico"><${I} />${id === "activity" && waiting ? html`<span class="badge-dot" aria-label=${`${waiting} waiting for you`}>${waiting}</span>` : null}</span><span class="tab-label">${label}</span></a>`)}
    </nav>
    <main class="stage">${page}</main>
    <${SheetHost} /><${Toasts} />
  </div>`;
}
render(html`<${App} />`, document.getElementById("app"));
