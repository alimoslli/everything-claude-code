// Shared pieces of the app's look: faces, icons, and the sheet that slides up to show a person or
// a place. Every screen uses these, so the app reads as one thing.
import { html, useState, useEffect, get, post, act, useLoad } from "/lib.js";
import { TheirPrint, ProfileSlice } from "/pages-a.js";

// ---- faces -------------------------------------------------------------------------------------
const HUES = [262, 186, 18, 320, 145, 210, 38, 290, 170, 350];
export function hueOf(name) {
  let h = 0;
  for (const c of String(name || "?")) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return HUES[h % HUES.length];
}
export const initials = (name) => String(name || "?").split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
export const firstName = (name) => String(name || "").split(/\s+/)[0];

// A face: initials on a colour of their own, with a ring like a story when there is something new.
export function Face({ name, size = 44, ring = false, waiting = false, anon = false }) {
  const h = hueOf(name);
  const bg = anon ? "linear-gradient(135deg,#d9d3e3,#bfb6cf)" : `linear-gradient(135deg,hsl(${h} 70% 62%),hsl(${(h + 40) % 360} 65% 45%))`;
  const inner = html`<span class="face-in" style=${`background:${bg};font-size:${Math.round(size * 0.36)}px`}>${anon ? "?" : initials(name)}</span>`;
  return html`<span class=${"face" + (ring ? " ring" : "") + (waiting ? " waiting" : "")} style=${`width:${size}px;height:${size}px`} aria-hidden="true">${inner}</span>`;
}

// ---- icons (simple strokes, one family) --------------------------------------------------------
const svg = (d) => html`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const Icon = {
  map: () => svg(html`<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>`),
  people: () => svg(html`<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2c2.3.2 4.1 1.8 4.6 4.8"/>`),
  spark: () => svg(html`<path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><path d="M12 8.5 13.3 11 16 12l-2.7 1-1.3 2.5-1.3-2.5L8 12l2.7-1z"/>`),
  bell: () => svg(html`<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>`),
  user: () => svg(html`<circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-6 7-6s6.2 2.4 7 6"/>`),
  close: () => svg(html`<path d="M6 6l12 12M18 6 6 18"/>`),
  back: () => svg(html`<path d="M15 5l-7 7 7 7"/>`),
  plus: () => svg(html`<path d="M12 5v14M5 12h14"/>`),
  minus: () => svg(html`<path d="M5 12h14"/>`),
  locate: () => svg(html`<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7.5"/>`),
  globe: () => svg(html`<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>`),
  chevron: () => svg(html`<path d="M9 5l7 7-7 7"/>`),
  check: () => svg(html`<path d="M5 12.5l4.5 4.5L19 7.5"/>`),
  send: () => svg(html`<path d="M4 12 20 4l-6 16-3-7z"/>`),
  pin: () => svg(html`<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>`),
};

// ---- the sheet ---------------------------------------------------------------------------------
// One sheet at a time, opened from anywhere: sheet.person(id), sheet.place(group), sheet.close().
let pushSheet = () => {};
export const sheet = {
  person: (id, opts = {}) => pushSheet({ kind: "person", id, ...opts }),
  place: (group) => pushSheet({ kind: "place", group }),
  close: () => pushSheet(null),
};

export function SheetHost() {
  const [s, setS] = useState(null);
  const [stack, setStack] = useState([]);
  useEffect(() => { pushSheet = (next) => { setStack((st) => (next && s ? [...st, s] : next ? st : [])); setS(next); }; });
  useEffect(() => {
    if (!s) return undefined;
    const esc = (e) => e.key === "Escape" && setS(null);
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [s]);
  if (!s) return null;
  const back = stack.length ? () => { setS(stack[stack.length - 1]); setStack(stack.slice(0, -1)); } : null;
  const close = () => { setS(null); setStack([]); };
  return html`<div class="sheet-host" onClick=${(e) => e.target === e.currentTarget && close()}>
    <section class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-grip"></div>
      <div class="sheet-top">
        ${back ? html`<button class="icon-btn" aria-label="Back" onClick=${back}><${Icon.back} /></button>` : html`<span></span>`}
        <button class="icon-btn" aria-label="Close" onClick=${close}><${Icon.close} /></button></div>
      ${s.kind === "person" ? html`<${PersonSheet} key=${s.id} id=${s.id} anon=${s.anon} />` : html`<${PlaceSheet} group=${s.group} />`}
    </section></div>`;
}

const STAGE = { suggested: "Suggested for you", connected: "Introduced", known: "In your circle", open: "Open to each other" };
const BALANCE = { balanced: "Good for both of you", "stronger for you than for them": "Better for you", "stronger for them than for you": "Better for them" };

function PersonSheet({ id, anon }) {
  const s = useLoad(() => get(`/people/${id}`), [id]);
  const [asked, setAsked] = useState(false);
  const d = s.data;
  if (s.error) return html`<p class="soft-note">${s.error}</p>`;
  if (!d) return html`<div class="sheet-loading"><span class="dotpulse"></span></div>`;
  const p = d.person;
  const stage = d.profile ? d.profile.stage : "suggested";
  const hidden = anon && stage === "suggested";
  const e = d.explanation;
  const ask = async () => { if (await act(() => post(`/matches/${p.id}/introduce`), `Asked. ${hidden ? "They" : firstName(p.display_name)} decide${hidden ? "" : "s"} privately.`)) setAsked(true); };
  return html`<div class="person-sheet">
    <div class="ps-head">
      <${Face} name=${p.display_name} size=${84} ring=${stage !== "suggested"} anon=${hidden} />
      <h2>${hidden ? `Someone in ${p.city}` : p.display_name}</h2>
      <div class="ps-sub">${p.headline}</div>
      <div class="ps-meta"><span class="pill"><${Icon.pin} />${p.city}</span><span class=${"pill " + (stage === "suggested" ? "" : "on")}>${STAGE[stage] || stage}</span>
        ${e && e.balance ? html`<span class="pill">${BALANCE[e.balance] || e.balance}</span>` : null}</div>
    </div>
    ${stage !== "suggested" ? html`<div class="ps-print"><${TheirPrint} d=${d} width=${260} height=${320} compact=${true} /></div>` : null}
    ${e ? html`<div class="ps-why"><h3>Why you two</h3><p>${e.summary}</p>
      ${(e.reasons || []).slice(0, 3).map((r) => html`<div class="why-row"><span class="why-dot"></span><div><b>${r.title}</b><span>${r.detail}</span></div></div>`)}</div>` : null}
    ${stage !== "suggested" ? html`<div class="ps-slice"><${ProfileSlice} p=${d.profile} person=${p} reload=${s.reload} /></div>` : null}
    ${stage === "suggested" ? html`<div class="sheet-actions">
      <button class="btn-primary wide" disabled=${asked} onClick=${ask}>${asked ? html`<${Icon.check} /> Asked` : "Ask for an introduction"}</button>
      <p class="fine">They decide privately. If they say no, you are never told.</p></div>` : null}
  </div>`;
}

function PlaceSheet({ group }) {
  const known = group.people.filter((p) => p.kind === "known");
  const waiting = group.people.filter((p) => p.kind === "waiting");
  const others = group.people.filter((p) => p.kind === "suggested");
  return html`<div class="place-sheet">
    <div class="place-head"><span class="place-icon"><${Icon.pin} /></span><div><h2>${group.title}</h2>
      <div class="ps-sub">${[known.length ? `${known.length} you know` : "", waiting.length ? `${waiting.length} waiting for you` : "", others.length ? `${others.length} you could meet` : ""].filter(Boolean).join(" · ")}</div></div></div>
    ${known.length ? html`<h3 class="list-title">Your people</h3><div class="list">${known.map((p) => html`<button class="list-row" onClick=${() => sheet.person(p.id)}>
      <${Face} name=${p.name} size=${44} ring=${true} /><span class="lr-text"><b>${p.name}</b><span>${p.headline}</span></span><${Icon.chevron} /></button>`)}</div>` : null}
    ${waiting.length ? html`<h3 class="list-title">Waiting for your answer</h3><div class="list">${waiting.map((p) => html`<a class="list-row" href="#/activity">
      <${Face} name=${p.name} size=${44} waiting=${true} /><span class="lr-text"><b>${p.name}</b><span>${p.headline}</span></span><${Icon.chevron} /></a>`)}</div>` : null}
    ${others.length ? html`<h3 class="list-title">People you could meet</h3><div class="list">${others.map((p) => html`<button class="list-row" onClick=${() => sheet.person(p.id, { anon: true })}>
      <${Face} name=${p.name} size=${44} anon=${true} /><span class="lr-text"><b>${p.headline || "Someone here"}</b><span>Names show once you are introduced</span></span><${Icon.chevron} /></button>`)}</div>` : null}
  </div>`;
}
