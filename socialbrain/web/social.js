// The four screens next to the map: People (who you could meet), Ask (say who you are looking
// for), Activity (introductions in motion) and You (your print, and everything else behind it).
import { html, useState, get, post, act, toast, useLoad } from "/lib.js";
import { PrintView, itemsFromMe, kindFor } from "/print-view.js";
import { hash32 } from "/print.js";
import { Face, Icon, sheet, firstName } from "/ui.js";

const BALANCE = { balanced: "Good for both of you", "stronger for you than for them": "Better for you", "stronger for them than for you": "Better for them" };

function Head({ title, sub, children }) {
  return html`<header class="screen-head"><div><h1>${title}</h1>${sub ? html`<p>${sub}</p>` : null}</div>${children}</header>`;
}
const Spinner = () => html`<div class="sheet-loading"><span class="dotpulse"></span></div>`;

// ---- People -------------------------------------------------------------------------------------
function Suggestion({ m, onAsked }) {
  const [asked, setAsked] = useState(false);
  const p = m.person;
  const e = m.explanation || {};
  const ask = async () => {
    if (await act(() => post(`/matches/${p.id}/introduce`), `Asked. ${firstName(p.display_name)} decides privately.`)) { setAsked(true); onAsked && onAsked(); }
  };
  return html`<article class="post">
    <button class="post-head" onClick=${() => sheet.person(p.id)}>
      <${Face} name=${p.display_name} size=${48} anon=${true} />
      <span class="post-who"><b>${p.display_name}</b><span>${p.headline}</span></span>
    </button>
    <div class="post-tags"><span class="pill accent">${e.headline || "Could matter to you"}</span><span class="pill"><${Icon.pin} />${p.city}</span>
      ${e.balance ? html`<span class="pill">${BALANCE[e.balance] || e.balance}</span>` : null}</div>
    <p class="post-text">${e.summary}</p>
    ${(() => { const rs = (e.reasons || []).filter((r) => !/each looking for/i.test(r.title)).slice(0, 2); /* the summary already says what you are each looking for */
      return rs.length ? html`<div class="post-why">${rs.map((r) => html`<span>${r.title}</span>`)}</div>` : null; })()}
    <footer class="post-actions">
      <button class="btn-primary" disabled=${asked} onClick=${ask}>${asked ? html`<${Icon.check} /> Asked` : "Ask for an introduction"}</button>
      <button class="btn-quiet" onClick=${() => sheet.person(p.id)}>Why</button>
    </footer>
  </article>`;
}

export function PeoplePage() {
  const known = useLoad(() => get("/known"));
  const m = useLoad(() => get("/matches?k=12"));
  const invite = async () => {
    const r = await act(() => post("/known/invite", { level: "friend" }));
    if (r) toast(`Your code: ${r.code}. Give it to someone you know; it lasts ${r.expires_in_days} days.`);
  };
  return html`<div class="screen">
    <${Head} title="People" sub="Your circle, and people it would be good to meet." />
    <div class="stories" role="list">
      <button class="story" role="listitem" onClick=${invite}><span class="story-add"><${Icon.plus} /></span><span>Invite</span></button>
      ${(known.data || []).map((k) => html`<button class="story" role="listitem" onClick=${() => sheet.person(k.person.id)}>
        <${Face} name=${k.person.display_name} size=${62} ring=${true} /><span>${firstName(k.person.display_name)}</span></button>`)}
    </div>
    <h2 class="section-title">Suggested for you</h2>
    ${m.data && m.data.hint ? html`<p class="soft-note">${m.data.hint}</p>` : null}
    ${m.data ? (m.data.matches.length ? m.data.matches.map((x) => html`<${Suggestion} key=${x.person.id} m=${x} />`)
      : html`<p class="soft-note">No suggestions yet. Tell Social Print what you are looking for on the Ask tab.</p>`) : m.error ? html`<p class="soft-note">${m.error}</p>` : html`<${Spinner} />`}
  </div>`;
}

// ---- Ask ------------------------------------------------------------------------------------------
const EXAMPLES = ["A cofounder who is strong in sales", "Four people for bouldering this weekend", "A mentor in product management", "People who share my music taste"];

function Found({ x, onDecide }) {
  const p = x.person || x.candidate;
  const status = x.approval_status;
  return html`<article class="post compact">
    <button class="post-head" onClick=${() => sheet.person(p.id)}>
      <${Face} name=${p.display_name} size=${44} anon=${true} /><span class="post-who"><b>${p.display_name}</b><span>${p.headline}</span></span></button>
    ${x.explanation ? html`<p class="post-text">${x.explanation.summary}</p>` : null}
    <footer class="post-actions">${status === "pending"
      ? html`<button class="btn-primary" onClick=${() => onDecide(x.approval_id, true)}>Introduce us</button><button class="btn-quiet" onClick=${() => onDecide(x.approval_id, false)}>Skip</button>`
      : html`<span class=${"pill " + (status === "approved" ? "on" : "")}>${status === "approved" ? "Asked" : "Skipped"}</span>`}</footer>
  </article>`;
}

export function AskPage() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [cur, setCur] = useState(null);
  const past = useLoad(() => get("/missions"));
  const run = async (t) => {
    const q = (t || text).trim();
    if (!q) return;
    setBusy(true);
    setText(q);
    const r = await act(() => post("/missions", { text: q }));
    setBusy(false);
    if (r) { setCur(r); past.reload(); }
  };
  const decide = async (id, yes) => {
    await act(() => post(`/approvals/${id}`, { approve: yes }), yes ? "Asked. They decide privately." : "Skipped. Nothing was sent.");
    if (cur) setCur(await get(`/missions/${cur.id}`));
  };
  const r = (cur && cur.result) || {};
  return html`<div class="screen">
    <div class="ask-hero">
      <span class="ask-orb"><${Icon.spark} /></span>
      <h1>Who are you looking for?</h1>
      <p>Say it the way you would to a friend. Nothing is sent to anyone until you say so.</p>
      <form class="ask-box" onSubmit=${(e) => { e.preventDefault(); run(); }}>
        <input aria-label="Who are you looking for" placeholder="e.g. a designer in the Bay Area who climbs" value=${text} onInput=${(e) => setText(e.target.value)} />
        <button class="send" aria-label="Ask" disabled=${busy || !text.trim()}>${busy ? html`<span class="dotpulse small"></span>` : html`<${Icon.send} />`}</button>
      </form>
      ${!cur ? html`<div class="ask-examples">${EXAMPLES.map((x) => html`<button onClick=${() => run(x)} disabled=${busy}>${x}</button>`)}</div>` : null}
    </div>
    ${cur ? html`
      ${cur.spec && cur.spec.title ? html`<p class="understood">Looking for <b>${cur.spec.title.replace(/^Find /, "").toLowerCase()}</b>${cur.spec.seeking && cur.spec.seeking.length ? html` · ${cur.spec.seeking.join(", ")}` : null}</p>` : null}
      ${(r.notes || []).map((n) => html`<p class="soft-note">${n}</p>`)}
      ${r.group ? html`<p class="soft-note">A group of ${r.group.size}: you and ${r.group.members.map((p) => firstName(p.display_name)).join(", ")}${r.group.common_slots.length ? `. Everyone is free ${r.group.common_slots.join(", ")}` : ""}.</p>` : null}
      ${(r.matches || []).map((x) => html`<${Found} x=${x} onDecide=${decide} />`)}
      ${!(r.matches || []).length && !(r.notes || []).length ? html`<p class="soft-note">No one fits yet. Try saying it another way.</p>` : null}
      <button class="btn-quiet center" onClick=${() => { setCur(null); setText(""); }}>Ask something else</button>` : null}
    ${!cur && (past.data || []).length ? html`<h2 class="section-title">Asked before</h2>
      <div class="list">${past.data.slice(0, 6).map((m) => html`<button class="list-row" onClick=${async () => setCur(await get(`/missions/${m.id}`))}>
        <span class="list-ico"><${Icon.spark} /></span><span class="lr-text"><b>${m.text}</b><span>${(m.result.matches || []).length} people</span></span><${Icon.chevron} /></button>`)}</div>` : null}
  </div>`;
}

// ---- Activity -------------------------------------------------------------------------------------
function Introduced({ i }) {
  const copy = async () => { try { await navigator.clipboard.writeText(i.opener.text); toast("Copied. Send it however you like."); } catch { toast("Could not copy here.", true); } };
  return html`<article class="post">
    <button class="post-head" onClick=${() => sheet.person(i.other.id)}>
      <${Face} name=${i.other.display_name} size=${48} ring=${true} /><span class="post-who"><b>${i.other.display_name}</b><span>${i.other.headline}</span></span></button>
    <div class="post-tags"><span class="pill on"><${Icon.check} />You both said yes</span></div>
    <p class="post-text">Reach ${firstName(i.other.display_name)} at <b>${i.contact.email}</b></p>
    ${i.opener ? html`<div class="opener"><span>A first message, if it helps</span><p>${i.opener.text}</p><button class="btn-quiet" onClick=${copy}>Copy</button></div>` : null}
  </article>`;
}

export function ActivityPage({ meta, onChange }) {
  const s = useLoad(() => get("/introductions"));
  const reload = () => { s.reload(); onChange && onChange(); };
  const respond = (i, yes) => act(() => post(`/introductions/${i.id}/respond`, { accept: yes }), yes ? "Done. If they say yes too, you are introduced." : "Declined. They are never told.").then(reload);
  const d = s.data || [];
  const waiting = d.filter((i) => i.state === "awaiting_you");
  const mutual = d.filter((i) => i.state === "mutual");
  const theirs = d.filter((i) => i.state === "awaiting_them");
  return html`<div class="screen">
    <${Head} title="Activity" sub="Introductions in motion. Both people decide privately." />
    ${!s.data && !s.error ? html`<${Spinner} />` : null}
    ${waiting.length ? html`<h2 class="section-title">Waiting for you</h2>${waiting.map((i) => html`<article class="post highlight">
      <button class="post-head" onClick=${() => sheet.person(i.other.id)}>
        <${Face} name=${i.other.display_name} size=${48} waiting=${true} anon=${true} /><span class="post-who"><b>${i.other.display_name}</b><span>${i.other.headline}</span></span></button>
      ${i.reason ? html`<p class="post-text">${i.reason.summary}</p>` : null}
      <footer class="post-actions"><button class="btn-primary" onClick=${() => respond(i, true)}>Yes, introduce us</button><button class="btn-quiet" onClick=${() => respond(i, false)}>Not now</button></footer>
    </article>`)}` : null}
    ${mutual.length ? html`<h2 class="section-title">Introduced</h2>${mutual.map((i) => html`<${Introduced} i=${i} />`)}` : null}
    ${theirs.length ? html`<h2 class="section-title">Waiting for them</h2><div class="list">${theirs.map((i) => html`<button class="list-row" onClick=${() => sheet.person(i.other.id)}>
      <${Face} name=${i.other.display_name} size=${40} anon=${true} /><span class="lr-text"><b>${i.other.display_name}</b><span>They have not answered yet</span></span><${Icon.chevron} /></button>`)}</div>` : null}
    ${s.data && !waiting.length && !mutual.length && !theirs.length ? html`<p class="soft-note">Nothing in motion. Ask for an introduction from People or the map.</p>` : null}
    ${meta.demo_mode ? html`<div class="demo-tools"><span>Demo world</span>
      <button class="btn-quiet" onClick=${() => act(() => post("/demo/simulate-responses")).then((r) => { if (r) toast(`${r.answered} answered, ${r.accepted} said yes`); reload(); })}>Let them answer</button>
      <button class="btn-quiet" onClick=${() => act(() => post("/demo/cycle")).then((r) => { if (r) toast(`${r.proposed} new introductions proposed`); reload(); })}>Run a week</button></div>` : null}
    <a class="more-link" href="#/more/introductions">Everything, including looking back on past introductions <${Icon.chevron} /></a>
  </div>`;
}

// ---- You ------------------------------------------------------------------------------------------
const KINDS = [["interest", "Love"], ["skill", "Do"], ["music", "Listen to"], ["project", "Made"], ["goal", "Want"]];

async function addItem(dimension, text) {
  try { return await post("/me/attributes", { dimension, text }); }
  catch (e) {
    if (!(e.data && e.data.needs_confirmation)) { toast(e.message, true); return undefined; }
    if (!window.confirm(e.message)) return undefined;
    return act(() => post("/me/attributes", { dimension, text, confirm_sensitive: true }));
  }
}

const SETTINGS = [["me", "Your full profile", "Everything Social Print knows, and who sees what"], ["sources", "Connected accounts", "GitHub, Spotify and others, all optional"],
  ["privacy", "Privacy", "What may be used, your history, your data"], ["network", "Your network", "Who you are connected to, drawn as a web"],
  ["search", "Search", "Look for someone in particular"], ["missions", "Past asks", "Everything you asked for, step by step"], ["evidence", "How well it works", "The measurements behind the matching"]];

export function YouPage({ meta, onSignOut }) {
  const me = useLoad(() => get("/me"));
  const known = useLoad(() => get("/known"));
  const [kind, setKind] = useState("interest");
  const [text, setText] = useState("");
  const d = me.data;
  if (!d) return html`<div class="screen">${me.error ? html`<p class="soft-note">${me.error}</p>` : html`<${Spinner} />`}</div>`;
  const add = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (await addItem(kind, text.trim())) { setText(""); me.reload(); }
  };
  const seed = hash32(d.user.id);
  const width = Math.min(300, (typeof innerWidth === "number" ? innerWidth : 400) - 64);
  return html`<div class="screen you">
    <div class="you-hero">
      <div class="you-print"><${PrintView} items=${itemsFromMe(d, known.data || [])} seed=${seed} kind=${kindFor(d.intents, seed)} viewer="self" name=${d.user.display_name} width=${width} height=${Math.round(width * 1.25)} compact=${true} /></div>
      <h1>${d.user.display_name}</h1>
      <p class="you-line">${d.user.headline}</p>
      <div class="ps-meta"><span class="pill"><${Icon.pin} />${d.user.city}</span>${meta.demo_mode ? html`<span class="pill">Demo world</span>` : null}</div>
    </div>
    ${(d.intents || []).filter((i) => i.active).length ? html`<h2 class="section-title">Looking for</h2>
      <div class="chips">${d.intents.filter((i) => i.active).map((i) => html`<span class="chip-soft">${i.title.replace(/^Find (a |an )?/, "")}</span>`)}</div>` : null}
    <h2 class="section-title">Add to your print</h2>
    <form class="add-box" onSubmit=${add}>
      <div class="kind-row">${KINDS.map(([k, l]) => html`<button type="button" class=${kind === k ? "on" : ""} onClick=${() => setKind(k)}>${l}</button>`)}</div>
      <div class="ask-box small"><input aria-label="Something about you" placeholder=${kind === "music" ? "e.g. jazz, Frank Ocean" : kind === "skill" ? "e.g. python, pottery" : "e.g. climbing, film photography"} value=${text} onInput=${(e) => setText(e.target.value)} />
        <button class="send" aria-label="Add" disabled=${!text.trim()}><${Icon.plus} /></button></div>
    </form>
    <h2 class="section-title">Settings</h2>
    <div class="list">${SETTINGS.map(([id, t, sub]) => html`<a class="list-row" href=${"#/more/" + id}><span class="lr-text"><b>${t}</b><span>${sub}</span></span><${Icon.chevron} /></a>`)}
      <button class="list-row danger" onClick=${onSignOut}><span class="lr-text"><b>Sign out</b></span></button></div>
  </div>`;
}

