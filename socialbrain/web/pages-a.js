// Sign-in, My Social Print, Sources, Matches.
import { html, useState, useEffect, api, get, post, auth, act, toast, useLoad, Loading, StatusBadge, Legend, Switch, Person, Explanation, title, pct, when } from "/lib.js";
import { PrintView, itemsFromMe, itemsFromProfile, kindFor } from "/print-view.js";
import { hash32 } from "/print.js";

// Your print: your profile, drawn. It grows as you add to it.
function MyPrint({ me }) {
  const k = useLoad(() => get("/known"));
  if (!k.data && !k.error) return html`<div class="card print-card" style="min-height:460px"></div>`;
  const items = itemsFromMe(me, k.data || []);
  const seed = hash32(me.user.id);
  return html`<div class="card print-card"><${PrintView} items=${items} seed=${seed} kind=${kindFor(me.intents, seed)} viewer="self" name=${me.user.display_name} /></div>`;
}

// Someone's print, as much of it as they have shared with you. Never shown before you are connected.
export function TheirPrint({ d, width, height, compact }) {
  const me = useLoad(() => get("/me"));
  if (!d || !d.profile || d.profile.stage === "suggested" || !me.data) return null;
  const seed = hash32(d.person.id);
  return html`<div class="print-card"><${PrintView} items=${itemsFromProfile(d, itemsFromMe(me.data))} seed=${seed} kind=${kindFor(null, seed)} viewer="other"
    name=${d.person.display_name} undiscovered=${d.profile.undiscovered || 0} next=${d.profile.next} width=${width || 300} height=${height || 380} compact=${compact} /></div>`;
}

export function Login({ meta, onDone }) {
  const [mode, setMode] = useState("login");
  const [f, setF] = useState({ email: "", password: "", display_name: "", adult: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const up = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e, creds) => {
    if (e) e.preventDefault();
    setBusy(true); setErr("");
    try {
      const body = creds || f;
      const r = await api("POST", mode === "signup" && !creds ? "/auth/signup" : "/auth/login", body);
      auth.set(r.token); onDone();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return html`<div class="login">
    <div class="brand" style="padding-left:0"><${Logo} /> Social Print</div>
    <h1>${mode === "login" ? "Sign in" : "Create your Social Print"}</h1>
    <p class="lead">An identity and compatibility network you own. It works without any other platform; connecting one is optional.</p>
    ${meta && meta.demo_account ? html`<div class="card tight"><b>Local demo</b><p class="muted" style="margin:.2rem 0 .6rem">A synthetic world is loaded. Everyone in it is fabricated.</p>
      <button class="primary" disabled=${busy} onClick=${() => submit(null, meta.demo_account)}>Enter as the demo member</button></div>` : null}
    <form class="card" onSubmit=${submit}>
      ${err ? html`<div class="error" role="alert">${err}</div>` : null}
      ${mode === "signup" ? html`<div class="field"><label for="dn">Name</label><input id="dn" required value=${f.display_name} onInput=${up("display_name")} /></div>` : null}
      <div class="field"><label for="em">Email</label><input id="em" type="email" required autocomplete="username" value=${f.email} onInput=${up("email")} /></div>
      <div class="field"><label for="pw">Password</label><input id="pw" type="password" required minlength="8" autocomplete=${mode === "login" ? "current-password" : "new-password"} value=${f.password} onInput=${up("password")} /></div>
      ${mode === "signup" ? html`<label class="row" style="font-weight:500;margin-bottom:10px"><input type="checkbox" style="width:auto" required checked=${f.adult} onChange=${(e) => setF({ ...f, adult: e.target.checked })} /> I am 18 or older. Social Print is for adults only.</label>` : null}
      <div class="row between"><button class="primary" disabled=${busy}>${mode === "login" ? "Sign in" : "Create account"}</button>
        <button type="button" class="ghost" onClick=${() => { setMode(mode === "login" ? "signup" : "login"); setErr(""); }}>${mode === "login" ? "Create an account" : "I already have an account"}</button></div>
    </form></div>`;
}
export const Logo = () => html`<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#1f3a5f"/><path d="M11 13L21 12L17 21Z" fill="none" stroke="#fff" stroke-width="1.2" opacity=".7"/><circle cx="11" cy="13" r="3.2" fill="#fff"/><circle cx="21" cy="12" r="2.4" fill="#7fd1c1"/><circle cx="17" cy="21" r="2.8" fill="#f2c26b"/></svg>`;

// ---- My Social Print ------------------------------------------------------------------------
const DIMS = [["interest", "Interests"], ["music", "Music"], ["skill", "Skills"], ["project", "Projects"], ["profession", "Work"], ["goal", "Goals"]];
const VIS = { private: "Private: stored, never used", matching: "Used for matching, never shown", shareable: "May be named to a match" };

// Add a profile item. Anything personal (faith, health, orientation, origin, politics) is saved
// only after the member has read what it will and will not be used for, and said yes.
async function addItem(dimension, text) {
  try { return await post("/me/attributes", { dimension, text }); }
  catch (e) {
    if (!(e.data && e.data.needs_confirmation)) { toast(e.message, true); return undefined; }
    if (!window.confirm(e.message)) return undefined;
    return act(() => post("/me/attributes", { dimension, text, confirm_sensitive: true }), "Added. Only people who chose the same will ever see it.");
  }
}

function AttributeChip({ a, reload }) {
  const cycle = a.dimension === "identity" ? { matching: "private", private: "matching" } : { shareable: "matching", matching: "private", private: "shareable" };
  return html`<span class=${"chip s-" + a.status} title=${`${a.label} — source: ${a.source}. ${VIS[a.visibility]}`}>
    ${a.label}
    <button class="small" aria-label=${`Visibility of ${a.label}: ${a.visibility}. Change`} title=${VIS[a.visibility] + ". Click to change."}
      onClick=${() => act(() => api("PATCH", `/me/attributes/${a.id}`, { visibility: cycle[a.visibility] })).then(reload)}>${a.visibility === "shareable" ? "◉" : a.visibility === "matching" ? "◐" : "○"}</button>
    <button aria-label=${`Remove ${a.label}`} onClick=${() => act(() => api("DELETE", `/me/attributes/${a.id}`)).then(reload)}>×</button></span>`;
}

function AddAttribute({ meta, reload }) {
  const [dim, setDim] = useState("interest");
  const [text, setText] = useState("");
  const add = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (await addItem(dim, text)) { setText(""); reload(); }
  };
  return html`<form class="row inline" onSubmit=${add}>
    <select aria-label="Kind" value=${dim} onChange=${(e) => setDim(e.target.value)} style="flex:0 0 130px">${DIMS.map(([d, l]) => html`<option value=${d}>${l}</option>`)}</select>
    <input aria-label="What to add" list="sugg" placeholder="e.g. climbing, python, jazz" value=${text} onInput=${(e) => setText(e.target.value)} />
    <datalist id="sugg">${((meta.suggestions || {})[dim] || []).map((s) => html`<option value=${s} />`)}</datalist>
    <button class="primary">Add</button></form>`;
}

function Review({ items, reload }) {
  if (!items.length) return null;
  const decide = (a, accept) => act(() => post(`/me/attributes/${a.id}/review`, { accept })).then(reload);
  return html`<div class="card" style="border-color:var(--warn-line)">
    <h2>Waiting for your review (${items.length})</h2>
    <p class="muted">These are Social Print's interpretations of data you authorized. They are not treated as facts about you. Until you confirm one it counts for half in matching and is never named to anyone else.</p>
    <div class="scroll"><table><thead><tr><th>Suggestion</th><th>Why</th><th>Confidence</th><th></th></tr></thead><tbody>
    ${items.map((a) => html`<tr><td><b>${a.label}</b><br/><small>${title(a.dimension)}</small></td>
      <td><small>From ${a.source}${a.provenance && a.provenance.evidence ? ": " + String(typeof a.provenance.evidence === "string" ? a.provenance.evidence : Object.values(a.provenance.evidence).join(" · ")).slice(0, 140) : ""}</small></td>
      <td>${pct(a.confidence)}%</td>
      <td class="row" style="flex-wrap:nowrap"><button class="small primary" onClick=${() => decide(a, true)}>That's right</button><button class="small" onClick=${() => decide(a, false)}>Not me</button></td></tr>`)}
    </tbody></table></div></div>`;
}

const PATIENCE = { urgent: "I need this soon", normal: "No rush", patient: "I would rather wait for the right person" };

function Intents({ meta, intents, reload }) {
  const [kind, setKind] = useState("collaborator");
  const [desc, setDesc] = useState("");
  const [seeking, setSeeking] = useState("");
  const add = async (e) => {
    e.preventDefault();
    const s = seeking.split(",").map((x) => x.trim()).filter(Boolean);
    if (await act(() => post("/me/intents", { kind, description: desc, seeking: s }))) { setDesc(""); setSeeking(""); reload(); }
  };
  const clock = (i, body) => act(() => api("PATCH", `/me/intents/${i.id}`, body)).then(reload);
  return html`<div class="card"><h2>What you are looking for</h2>
    <p class="muted">Matching starts here: you are only suggested to people whose intent answers yours, and the other way round. How soon you need it decides when you are introduced, not to whom.</p>
    ${intents.length ? intents.map((i) => html`<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="row between">
        <div><b>${i.title}</b> ${i.description ? html`<span class="muted">— ${i.description}</span>` : null}
          ${i.seeking.length ? html`<div><small>Looking for: ${i.seeking.map((s) => s.label).join(", ")}</small></div>` : null}</div>
        <button class="small" onClick=${() => act(() => api("DELETE", `/me/intents/${i.id}`)).then(reload)}>Remove</button></div>
      <div class="row" style="margin-top:6px"><select aria-label=${`How soon: ${i.title}`} style="width:auto" value=${i.patience} onChange=${(e) => clock(i, { patience: e.target.value })}>
          ${Object.entries(PATIENCE).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>
        <label class="row" style="margin:0;font-weight:500"><small>Needed by</small>
          <input type="date" aria-label=${`Needed by: ${i.title}`} style="width:auto" value=${i.needed_by ? i.needed_by.slice(0, 10) : ""}
            onChange=${(e) => clock(i, e.target.value ? { needed_by: e.target.value + "T23:59:00" } : { clear_date: true })} /></label></div></div>`)
      : html`<div class="note">No intent yet. Without one you will not get useful matches.</div>`}
    <form class="stack" style="margin-top:12px" onSubmit=${add}>
      <div class="row inline"><select aria-label="Intent" value=${kind} onChange=${(e) => setKind(e.target.value)}>${Object.entries(meta.intent_kinds || {}).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>
        <input aria-label="Skills wanted, comma separated" placeholder="Skills wanted (optional, comma separated)" value=${seeking} onInput=${(e) => setSeeking(e.target.value)} /></div>
      <div class="row inline"><input aria-label="In your words" placeholder="In your words (optional)" value=${desc} onInput=${(e) => setDesc(e.target.value)} /><button class="primary">Add intent</button></div>
    </form></div>`;
}

// Personal things the member chooses to be matched on. Kept apart from the rest of the profile.
function Chosen({ items, reload }) {
  const [text, setText] = useState("");
  const add = async (e) => { e.preventDefault(); if (text.trim() && await addItem("identity", text)) { setText(""); reload(); } };
  return html`<div class="card"><h2>Things I choose to be matched on</h2>
    <p class="muted">Faith, community, health, orientation, where you are from: anything personal that matters to who you want to meet. Social Print never guesses these. If you add one, it does one thing: people who chose the same rank higher for you, and you for them. Nobody else sees it, it never filters anyone out, and it is never used for hiring. ◐ on · ○ paused.</p>
    <div>${(items || []).map((a) => html`<${AttributeChip} a=${a} reload=${reload} />`)}</div>
    <form class="row inline" style="margin-top:8px" onSubmit=${add}><input aria-label="Something personal to be matched on" placeholder="e.g. Muslim, LGBTQ, single parent, ADHD" value=${text} onInput=${(e) => setText(e.target.value)} /><button>Add</button></form></div>`;
}

// What the member can give back that is not a skill: a discount, a ticket, an introduction.
function Perks({ items, reload }) {
  const [text, setText] = useState("");
  const add = async (e) => { e.preventDefault(); if (text.trim() && await addItem("perk", text)) { setText(""); reload(); } };
  return html`<div class="card"><h2>What I can offer in return</h2>
    <p class="muted">Not everything you can give is a skill. A staff discount, a spare ticket, a studio to borrow, an introduction. When someone would be doing you more of a favour than you can return with what you know, this is what evens it out. It is shown to them as part of the exchange.</p>
    <div>${(items || []).map((a) => html`<${AttributeChip} a=${a} reload=${reload} />`)}</div>
    <form class="row inline" style="margin-top:8px" onSubmit=${add}><input aria-label="Something you can offer in return" placeholder="e.g. my staff discount at a clothing store" maxlength="120" value=${text} onInput=${(e) => setText(e.target.value)} /><button>Add</button></form></div>`;
}

// A profile opens in stages. `p` is what the server lets this viewer see right now.
const SLICE_LABEL = { interest: "Interests", music: "Music", skill: "Skills", project: "Projects", profession: "Work", goal: "Goals", perk: "Offers in return" };
export function ProfileSlice({ p, person, reload }) {
  if (!p) return null;
  const dims = Object.entries(p.items || {});
  const toggle = (on) => act(() => post(`/people/${person.id}/open`, { open: on }), on ? "Done. Your full profile opens to them when they do the same." : "Closed again.").then(reload);
  return html`<div style="margin-top:10px">
    <div class="row between"><b>${p.stage === "open" ? "Full profile" : p.stage === "connected" ? "What relates to why you met" : "Profile"}</b>
      <span class=${"tag " + (p.stage === "open" ? "ok" : "")}>${p.stage === "open" ? "Open to each other" : p.stage === "connected" ? "Connected" : "Not introduced yet"}</span></div>
    <small>${p.about}</small>
    ${p.stage === "open" && p.bio ? html`<p style="margin:8px 0 0">${p.bio}</p>` : null}
    ${dims.map(([dim, items]) => html`<h3 style="margin-top:8px">${SLICE_LABEL[dim] || title(dim)}</h3><div>${items.map((i) => html`<span class=${"chip plain s-" + i.status} title=${i.status === "verified" ? "Verified" : "They said"}>${i.label}</span>`)}</div>`)}
    ${p.stage === "connected" && !dims.length ? html`<p class="muted" style="margin:6px 0 0"><small>They have not marked anything in this area as shareable.</small></p>` : null}
    ${p.stage === "connected" ? html`<div class="row" style="margin-top:10px">
      ${p.you_opened ? html`<small>You offered your full profile. It opens when ${person.display_name} does the same.</small><button class="small" onClick=${() => toggle(false)}>Take it back</button>`
        : html`<button class="small" onClick=${() => toggle(true)}>${p.they_opened ? `${person.display_name} opened up. Open yours too` : "Open my full profile to them"}</button>
          <small>The rest stays closed until you both choose to open it.</small>`}</div>` : null}
    ${p.stage === "open" ? html`<div class="row" style="margin-top:10px"><button class="small ghost" onClick=${() => toggle(false)}>Close my full profile to them</button></div>` : null}
  </div>`;
}

function Safety({ user, meta, reload }) {
  const verify = async () => { const s = await act(() => post("/safety/verify/start")); if (s && await act(() => post("/safety/verify/finish", { session: s.session }), "Checked: a real adult.")) reload(); };
  return html`<div class="card tight"><div class="row between"><span><b>Adults only.</b> ${user.verification === "id_checked" ? "Your identity is checked: a real person, 18 or older." : "You confirmed you are 18 or older."}
    ${meta.id_check_required && user.verification !== "id_checked" ? " An identity check is required before you can be matched." : ""}</span>
    ${user.verification !== "id_checked" ? html`<button class="small" onClick=${verify}>Check my identity${meta.demo_mode ? " (simulated)" : ""}</button>` : html`<span class="tag ok">Identity checked</span>`}</div>
    ${user.on_hold ? html`<div class="error" role="alert" style="margin-top:8px">Your account is paused while we review it. You are not being matched with anyone for now.</div>` : null}</div>`;
}

function RightNow() {
  const s = useLoad(() => get("/me/life-events"));
  const [kind, setKind] = useState("busy");
  const [until, setUntil] = useState("");
  const d = s.data;
  const add = async (e) => {
    e.preventDefault();
    if (await act(() => post("/me/life-events", { kind, ends_at: until ? until + "T23:59:00" : null }), "Saved.")) { setUntil(""); s.reload(); }
  };
  return html`<div class="card"><h2>Right now</h2>
    <p class="muted">Tell Social Print what is going on and it will time introductions around it. Only you see this; a match is never told why the timing is off.</p>
    ${d && d.events.length ? d.events.map((ev) => html`<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--line)">
        <span><b>${ev.title}</b> <small>${ev.ends_at ? `until ${when(ev.ends_at)}` : "until you remove it"}</small></span>
        <button class="small" onClick=${() => act(() => api("DELETE", `/me/life-events/${ev.id}`)).then(s.reload)}>Remove</button></div>`)
      : html`<small>Nothing set. Introductions arrive whenever there is a good one.</small>`}
    <form class="row inline" style="margin-top:10px" onSubmit=${add}>
      <select aria-label="What is going on" value=${kind} onChange=${(e) => setKind(e.target.value)}>${Object.entries((d && d.kinds) || {}).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>
      <input type="date" aria-label="Until" style="width:auto" value=${until} onInput=${(e) => setUntil(e.target.value)} /><button>Add</button></form></div>`;
}

function Basics({ user, slots, attrs, reload }) {
  const [f, setF] = useState(user);
  useEffect(() => setF(user), [user.id]);
  const save = async (e) => {
    e.preventDefault();
    const r = await act(() => api("PATCH", "/me", { display_name: f.display_name, headline: f.headline, bio: f.bio, city: f.city, remote_ok: f.remote_ok,
      max_distance_km: Number(f.max_distance_km) || 50, discoverable: f.discoverable }), "Saved");
    if (r && r.proposed.length) toast(`${r.proposed.length} suggestion(s) from your bio are waiting for your review`);
    reload();
  };
  const have = new Set((attrs || []).map((a) => a.concept));
  const byConcept = Object.fromEntries((attrs || []).map((a) => [a.concept, a]));
  const toggleSlot = (s) => act(() => have.has(s) ? api("DELETE", `/me/attributes/${byConcept[s].id}`) : post("/me/attributes", { dimension: "availability", text: s })).then(reload);
  const up = (k) => (e) => setF({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  return html`<form class="card" onSubmit=${save}><h2>Basics</h2>
    <div class="grid two" style="gap:0 16px">
      <div class="field"><label for="b1">Name</label><input id="b1" value=${f.display_name} onInput=${up("display_name")} /></div>
      <div class="field"><label for="b2">Headline</label><input id="b2" value=${f.headline} onInput=${up("headline")} /></div>
      <div class="field"><label for="b3">City</label><input id="b3" value=${f.city} onInput=${up("city")} /></div>
      <div class="field"><label for="b4">How far you would travel to meet (km)</label><input id="b4" type="number" min="1" value=${f.max_distance_km} onInput=${up("max_distance_km")} /></div>
    </div>
    <div class="field"><label for="b5">About you</label><textarea id="b5" value=${f.bio} onInput=${up("bio")} placeholder="Write freely. Social Print will suggest profile items from this text and ask you to confirm each one."></textarea></div>
    <div class="field"><label>When you are usually free</label><div>${slots.map((s) => html`<button type="button" class=${"small" + (have.has(s) ? " primary" : "")} aria-pressed=${have.has(s)} style="margin:0 6px 6px 0" onClick=${() => toggleSlot(s)}>${title(s)}</button>`)}</div></div>
    <div class="row"><label class="row" style="font-weight:500;margin:0"><input type="checkbox" style="width:auto" checked=${f.remote_ok} onChange=${up("remote_ok")} /> Open to remote connections</label>
      <label class="row" style="font-weight:500;margin:0"><input type="checkbox" style="width:auto" checked=${f.discoverable} onChange=${up("discoverable")} /> Discoverable by others</label>
      <span class="spacer"></span><button class="primary">Save</button></div></form>`;
}

function Chat({ reload }) {
  const [msg, setMsg] = useState("");
  const [log, setLog] = useState([]);
  const send = async (e) => {
    e.preventDefault();
    if (!msg.trim()) return;
    const r = await act(() => post("/me/chat", { message: msg }));
    if (r) { setLog([...log, { you: msg, reply: r.reply }]); setMsg(""); reload(); }
  };
  return html`<div class="card"><h2>Tell the identity agent about yourself</h2>
    <p class="muted">It proposes; you approve. Nothing it understands becomes part of your profile without your confirmation.</p>
    ${log.map((l) => html`<div class="note"><b>You:</b> ${l.you}<br/><b>Agent:</b> ${l.reply}</div>`)}
    <form class="row inline" onSubmit=${send}><input aria-label="Message" placeholder="e.g. I play chess, I'm learning Rust and I want to find a mentor" value=${msg} onInput=${(e) => setMsg(e.target.value)} /><button class="primary">Send</button></form></div>`;
}

export function Me({ meta }) {
  const s = useLoad(() => get("/me"));
  const d = s.data;
  return html`<${Loading} state=${s}>${d ? html`
    <h1>My Social Print</h1>
    <p class="lead">Your native identity. It belongs to you, works with no other platform connected, and records where every item came from.</p>
    <${MyPrint} me=${d} />
    <div class="grid three">
      <div class="card tight"><small>Profile completeness</small><div class="score">${pct(d.completeness)}%</div><div class="meter"><i style=${`width:${pct(d.completeness)}%`}></i></div></div>
      <div class="card tight"><small>Trust signals</small><div class="score">${pct(d.trust ? d.trust.score : 0)} / 100</div>
        <small>${d.trust && d.trust.reasons.length ? d.trust.reasons.map((r) => `${r.signal} (${r.effect > 0 ? "+" : ""}${Math.round(r.effect * 100)})`).join(" · ") : "No signals yet"}</small></div>
      <div class="card tight"><small>Waiting for review</small><div class="score">${d.pending_review.length}</div><small>Inferences are never treated as facts.</small></div>
    </div>
    <${Safety} user=${d.user} meta=${meta} reload=${s.reload} />
    <${Review} items=${d.pending_review} reload=${s.reload} />
    <div class="card"><div class="row between"><h2>What Social Print knows about you</h2></div>
      <${Legend} statuses=${meta.statuses} />
      <p class="muted" style="margin-top:8px"><small>◉ may be named to a match · ◐ used for matching but never shown · ○ private. Click the symbol on an item to change it.</small></p>
      ${DIMS.map(([dim, label]) => { const items = (d.attributes[dim] || []).filter((a) => a.review !== "pending"); return items.length ? html`<h3 style="margin-top:12px">${label}</h3><div>${items.map((a) => html`<${AttributeChip} a=${a} reload=${s.reload} />`)}</div>` : null; })}
      <hr/><${AddAttribute} meta=${meta} reload=${s.reload} />
    </div>
    <${Perks} items=${d.attributes.perk} reload=${s.reload} />
    <${Chosen} items=${d.attributes.identity} reload=${s.reload} />
    <${Intents} meta=${meta} intents=${d.intents} reload=${s.reload} />
    <${RightNow} />
    <div class="grid two"><${Basics} user=${d.user} slots=${meta.availability_slots || []} attrs=${d.attributes.availability} reload=${s.reload} /><${Chat} reload=${s.reload} /></div>
    ${d.trends && (d.trends.emerging.length || d.trends.fading.length) ? html`<div class="card"><h2>How your interests are moving</h2>
      ${d.trends.emerging.length ? html`<p><b>Recent:</b> ${d.trends.emerging.map((t) => t.label).join(", ")}</p>` : null}
      ${d.trends.fading.length ? html`<p><b>Fading</b> (not seen in recent data; counted less): ${d.trends.fading.map((t) => t.label).join(", ")}</p>` : null}</div>` : null}
  ` : null}<//>`;
}

// ---- Sources ---------------------------------------------------------------------------------
function SourceCard({ c, acc, health, live, demo, reload }) {
  const [busy, setBusy] = useState(false);
  const run = async (fn, ok) => { setBusy(true); const r = await act(fn, ok); setBusy(false); reload(); return r; };
  const report = (r) => r && toast(r.report.status === "ok" ? `Imported ${r.report.records} records: ${r.report.signals} signals, ${r.report.proposed} suggestions to review` : `${title(r.report.status)}: ${r.report.message}`, r.report.status !== "ok");
  const upload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    report(await run(() => api("POST", `/connectors/${c.provider}/import?filename=${encodeURIComponent(file.name)}`, file, true)));
    e.target.value = "";
  };
  const perm = (k, v) => run(() => api("PATCH", `/connectors/${c.provider}`, { [k]: v }));
  const down = health && health.state === "unavailable";
  return html`<div class="card">
    <div class="row between"><h2 style="margin:0">${c.title}</h2>
      <span class="row">${down ? html`<span class="tag bad">provider unavailable</span>` : null}
        ${acc ? html`<span class=${"tag " + (acc.status === "connected" ? "ok" : "warn")}>${title(acc.status)}</span>` : html`<span class="tag">not connected</span>`}
        <span class="tag" title=${c.feasibility}>${c.route === "api" ? "official API" : c.route === "export" ? "your export file" : "manual"}</span></span></div>
    <p style="margin:.4rem 0">${c.summary}</p>
    <small>${c.data_policy}</small>
    ${acc ? html`<hr/>
      <dl class="kv"><dt>Raw records held</dt><dd>${acc.raw_records} (encrypted, deleted after ${acc.retention_days} days)</dd>
        <dt>Profile items derived</dt><dd>${acc.derived_attributes}</dd><dt>Last sync</dt><dd>${when(acc.last_sync_at) || "—"}</dd>
        ${acc.last_error ? html`<dt>Last problem</dt><dd>${acc.last_error}</dd>` : null}</dl>
      <div class="stack" style="margin-top:10px">
        ${[["allow_analysis", "Analyse this data", "Off: everything derived from it that you did not confirm is removed."], ["allow_storage", "Store the raw records", "Off: raw records are deleted now; derived items stay."], ["allow_sharing", "Items from here may be named to matches", "Off: they are still used for matching, but never shown."]]
          .map(([k, l, hint]) => html`<div class="row"><${Switch} label=${l} checked=${acc[k]} disabled=${busy} onChange=${(v) => perm(k, v)} /><div><b>${l}</b><br/><small>${hint}</small></div></div>`)}
      </div>
      <div class="row" style="margin-top:12px">
        ${c.route === "api" ? html`<button disabled=${busy} onClick=${() => run(() => post(`/connectors/${c.provider}/sync`)).then(report)}>Sync now</button>` : null}
        <button class="danger" disabled=${busy} onClick=${() => confirm(`Disconnect ${c.title} and delete what came from it? Items you confirmed stay in your profile.`) && run(() => api("DELETE", `/connectors/${c.provider}?delete_data=true`), "Disconnected and deleted")}>Disconnect and delete</button>
      </div>`
    : html`<hr/><details><summary>What it would read</summary><ul style="margin:.4rem 0;padding-left:1.1rem">${c.scopes.map((s) => html`<li>${s.description} ${s.required ? "" : html`<small>(optional)</small>`}</li>`)}</ul>
        <small>If this source ever goes away: ${c.fallback}</small></details>
      <div class="row" style="margin-top:12px">
        ${c.route === "api" ? html`<button class="primary" disabled=${busy || down} onClick=${() => run(() => post(`/connectors/${c.provider}/connect`, {})).then(report)}>${live ? "Connect" : "Connect sample account"}</button>` : null}
        ${c.route === "export" ? html`<label class="btn" style="margin:0;cursor:pointer">Upload your export<input type="file" hidden onChange=${upload} /></label>
          ${demo ? html`<button disabled=${busy} onClick=${() => run(() => post(`/connectors/${c.provider}/import?sample=true`)).then(report)}>Use sample data</button>` : null}` : null}
      </div>${c.export_help ? html`<small style="display:block;margin-top:8px">${c.export_help}</small>` : null}`}
    ${demo && c.provider !== "manual" ? html`<div style="margin-top:10px"><button class="ghost small" onClick=${() => run(() => post(`/demo/provider/${c.provider}/${down ? "restore" : "shutdown"}`), down ? "Provider restored" : "Simulated: provider withdrew access")}>${down ? "Demo: restore this provider" : "Demo: simulate this provider shutting down"}</button></div>` : null}
  </div>`;
}

export function Sources({ meta }) {
  const s = useLoad(() => get("/connectors"));
  const d = s.data;
  return html`<${Loading} state=${s}>${d ? html`
    <h1>Connected sources</h1>
    <p class="lead">Optional. Each source only enriches your native profile, with the permissions you choose. If one disappears, Social Print keeps working with what remains.</p>
    ${!d.live ? html`<div class="note">Offline prototype: connections run against bundled sample data through the same code paths a live connection would use. No real account is contacted.</div>` : null}
    <div class="card"><h2>What feeds each part of your profile</h2>
      <div class="scroll"><table><thead><tr><th>Capability</th><th>Sources</th><th>State</th></tr></thead><tbody>
      ${Object.entries(d.capabilities).map(([cap, v]) => html`<tr><td><b>${title(cap)}</b></td>
        <td>${v.sources.map((x) => html`<span class=${"tag " + (x.status === "active" ? "ok" : "bad")} style="margin-right:6px">${x.source}${x.status === "active" ? "" : " · " + title(x.status)}</span>`)}</td>
        <td>${v.degraded ? html`<span class="tag warn">reduced, still available</span>` : html`<span class="tag ok">healthy</span>`}</td></tr>`)}
      </tbody></table></div>
      <small>Native identity is always a source, so no capability can drop to nothing.</small></div>
    <div class="grid two">${d.catalogue.filter((c) => c.provider !== "manual").map((c) => html`<${SourceCard} c=${c} acc=${d.accounts.find((a) => a.provider === c.provider)}
      health=${d.health.find((h) => h.provider === c.provider)} live=${d.live} demo=${meta.demo_mode} reload=${s.reload} />`)}</div>
  ` : null}<//>`;
}

// ---- Matches ---------------------------------------------------------------------------------
export function PersonPanel({ id, onClose }) {
  const s = useLoad(() => get(`/people/${id}`), [id]);
  const d = s.data;
  return html`<div class="card" style="border-color:var(--accent)"><div class="row between"><h2 style="margin:0">Profile</h2><button class="small" onClick=${onClose}>Close</button></div>
    <${Loading} state=${s}>${d ? html`<div style="margin-top:10px"><${Person} p=${d.person} />
      <${TheirPrint} d=${d} />
      <${ProfileSlice} p=${d.profile} person=${d.person} reload=${s.reload} />
      <p class="muted" style="margin-top:10px"><small>You only ever see what this person marked as shareable. Their viewing is logged in their access history, as yours is in yours.</small></p>
      ${d.paths && d.paths.length ? html`<h3 style="margin-top:10px">Ways to be introduced</h3>${d.paths.map((p) => html`<div class="reason">Through ${p.via.map((v) => v.display_name).join(" → ") || "a direct connection"} <small>(${p.hops} step${p.hops > 1 ? "s" : ""}, strength ${pct(p.strength)}%)</small></div>`)}
        <small>Only connections whose both ends allow path discovery are used.</small>` : null}
      ${d.explanation ? html`<h3 style="margin-top:10px">Why you two might matter to each other</h3><${Explanation} e=${d.explanation} />` : null}</div>` : null}<//></div>`;
}

export function MatchCard({ m, onIntro, onOpen, action }) {
  const e = m.explanation;
  return html`<div class="card">
    <div class="row between" style="align-items:flex-start"><${Person} p=${m.person || m.candidate}><span class="tag" style="margin-top:4px;display:inline-block">${e.headline}</span><//>
      <div style="text-align:right"><div class="score" title="Reciprocal score: high only when both of you benefit">${pct(m.score)}</div><small>mutual value</small></div></div>
    <${Explanation} e=${e} />
    ${m.timing ? html`<div class="reason" style="border-color:var(--line)"><b>${m.timing.headline}</b>${(m.timing.reasons || []).join(" ")}</div>` : null}
    <div class="row" style="margin-top:12px">${action || html`<button class="primary" onClick=${onIntro}>Ask for an introduction</button>`}
      ${onOpen ? html`<button onClick=${onOpen}>View profile</button>` : null}</div>
  </div>`;
}

export function Matches() {
  const s = useLoad(() => get("/matches?k=10"));
  const [open, setOpen] = useState(null);
  const d = s.data;
  const intro = (m) => act(() => post(`/matches/${m.person.id}/introduce`), `Request recorded. ${m.person.display_name} decides privately; you will only hear back if they also say yes.`).then(s.reload);
  return html`<${Loading} state=${s}>${d ? html`
    <h1>Matches</h1>
    <p class="lead">People where the value runs both ways. A strong match for you that offers them nothing scores low on purpose. Every suggestion says why, and what is uncertain.</p>
    ${d.hint ? html`<div class="note">${d.hint}</div>` : null}
    ${d.note ? html`<div class="note">${d.note}</div>` : null}
    ${open ? html`<${PersonPanel} id=${open} onClose=${() => setOpen(null)} />` : null}
    ${d.matches.length ? html`<small>Ranking: ${d.ranking}</small><div class="grid two" style="margin-top:8px">${d.matches.map((m) => html`<${MatchCard} m=${m} onIntro=${() => intro(m)} onOpen=${() => { setOpen(m.person.id); scrollTo({ top: 0, behavior: "smooth" }); }} />`)}</div>`
      : html`<div class="card empty">No matches yet. Add an intent and a few interests or skills on My Social Print.</div>`}
  ` : null}<//>`;
}
