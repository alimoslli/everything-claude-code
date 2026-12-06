// Missions, Introductions, Network, Search, Privacy, Evidence.
import { html, useState, useEffect, api, get, post, act, toast, useLoad, Loading, Switch, Person, Explanation, title, pct, when } from "/lib.js";
import { MatchCard, PersonPanel, ProfileSlice, TheirPrint } from "/pages-a.js";

// ---- Missions --------------------------------------------------------------------------------
const EXAMPLES = ["Find a cofounder who is strong in sales", "Put together a group of 4 for bouldering this weekend", "Find a mentor in product management",
  "Find three people to study machine learning with", "Who could help me with fundraising?", "Find people who share my music taste"];

function MissionResult({ m, reload }) {
  const decide = (id, approve) => act(() => post(`/approvals/${id}`, { approve }), approve ? "Approved. The request was sent; they decide privately." : "Rejected. Nothing was sent.").then(reload);
  const r = m.result || {};
  return html`<div class="card">
    <div class="row between"><h2 style="margin:0">“${m.text}”</h2><span class=${"tag " + (m.status === "failed" || m.status === "blocked" || m.status === "not_offered" ? "bad" : "ok")}>${title(m.status)}</span></div>
    ${m.spec && m.spec.kind ? html`<p class="muted" style="margin:.4rem 0">Understood as: <b>${m.spec.title}</b>
      ${m.spec.seeking.length ? html` · skills wanted: ${m.spec.seeking.join(", ")}` : null}${m.spec.focus.length ? html` · about: ${m.spec.focus.join(", ")}` : null}
      ${m.spec.in_person ? " · in person" : ""}${m.spec.group_size ? ` · group of ${m.spec.group_size}` : ""} <span class="tag">${m.spec.interpreted_by}</span></p>` : null}
    ${(r.notes || []).map((n) => html`<div class="note">${n}</div>`)}
    ${r.group ? html`<div class="note"><b>Proposed group of ${r.group.size}</b> (you + ${r.group.members.map((p) => p.display_name).join(", ")}).
      ${r.group.common_slots.length ? ` Everyone is free: ${r.group.common_slots.join(", ")}.` : ""} Chosen so the members also fit each other, not only you.</div>` : null}
    ${(r.matches || []).length ? html`<div class="grid two">${r.matches.map((x) => html`<${MatchCard} m=${x} action=${html`
        ${x.approval_status === "pending" ? html`<button class="primary" onClick=${() => decide(x.approval_id, true)}>Approve: ask for introduction</button><button onClick=${() => decide(x.approval_id, false)}>Don't send</button>`
          : html`<span class=${"tag " + (x.approval_status === "approved" ? "ok" : "")}>${x.approval_status === "approved" ? "Request sent" : x.approval_status === "rejected" ? "Not sent" : "—"}</span>`}
        <small style="flex-basis:100%">${x.meeting ? `${x.meeting.how}${x.meeting.slots.length ? " · both free: " + x.meeting.slots.join(", ") : ""}` : ""}
          ${(x.paths || []).length ? ` · could be introduced through ${x.paths[0].via.join(" → ")}` : ""}</small>`} />`)}</div>` : null}
    ${m.trace ? html`<details style="margin-top:6px"><summary>What the agents did (${m.trace.length} steps, all logged)</summary>
      <ol class="trace">${m.trace.map((t) => html`<li><span class="n">${t.step}</span><span class="agent">${t.agent}</span><span>${t.tool} <small>— ${t.summary}</small></span>
        <span class=${"tag " + (t.outcome === "ok" ? "ok" : t.outcome === "needs_approval" ? "warn" : "bad")}>${title(t.outcome)}</span></li>`)}</ol></details>` : null}
  </div>`;
}

export function Missions() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [current, setCurrent] = useState(null);
  const list = useLoad(() => get("/missions"));
  const agents = useLoad(() => get("/agents"));
  const run = async (t) => {
    const q = (t || text).trim();
    if (!q) return;
    setBusy(true);
    const m = await act(() => post("/missions", { text: q }));
    setBusy(false);
    if (m) { setCurrent(m); setText(""); list.reload(); }
  };
  const refresh = async () => { if (current) setCurrent(await get(`/missions/${current.id}`)); list.reload(); };
  return html`<h1>Intelligence Missions</h1>
    <p class="lead">Give a goal in your own words. Specialised agents interpret it, search, check trust, optimise the selection and draft introductions. They can read and reason on their own; anything that reaches another person waits for your approval.</p>
    <form class="card" onSubmit=${(e) => { e.preventDefault(); run(); }}>
      <label for="mi">Your mission</label>
      <div class="row inline"><input id="mi" value=${text} onInput=${(e) => setText(e.target.value)} placeholder="e.g. Find a cofounder who is strong in sales" /><button class="primary" disabled=${busy}>${busy ? "Working…" : "Run mission"}</button></div>
      <div style="margin-top:10px">${EXAMPLES.map((x) => html`<button type="button" class="small" style="margin:0 6px 6px 0" disabled=${busy} onClick=${() => run(x)}>${x}</button>`)}</div>
    </form>
    ${current ? html`<${MissionResult} m=${current} reload=${refresh} />` : null}
    <div class="grid two">
      <div class="card"><h2>Earlier missions</h2>${(list.data || []).length ? list.data.map((m) => html`<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--line)">
        <div><b>${m.text}</b><br/><small>${when(m.created_at)} · ${title(m.status)} · ${(m.result.matches || []).length} suggestion(s)</small></div>
        <button class="small" onClick=${async () => setCurrent(await get(`/missions/${m.id}`))}>Open</button></div>`) : html`<p class="muted">None yet.</p>`}</div>
      <div class="card"><h2>The agents and what each may do</h2>${(agents.data || []).map((a) => html`<details style="padding:4px 0"><summary style="text-transform:capitalize">${a.name}</summary>
        <small>${a.role}</small><ul style="margin:.3rem 0;padding-left:1.1rem;font-size:.88rem">${a.tools.map((t) => html`<li><code>${t.name}</code> — ${t.description}
          ${t.needs_your_approval ? html` <span class="tag warn">needs your approval</span>` : null}${t.requires.length ? html` <span class="tag">requires ${t.requires.join(", ")}</span>` : null}</li>`)}</ul></details>`)}
        <small>An agent that tries a tool outside its list is refused and the attempt is logged.</small></div>
    </div>`;
}

// ---- Introductions -----------------------------------------------------------------------------
const STATE = { awaiting_you: ["Your decision", "warn"], awaiting_them: ["Waiting for their answer", ""], mutual: ["You both said yes", "ok"], you_declined: ["You declined", ""], closed: ["Closed", ""] };

function Feedback({ intro, reload }) {
  const [f, setF] = useState(intro.feedback || { conversed: false, met: false, collaborated: false, rating: null, use_for_learning: false });
  const save = () => act(() => post(`/introductions/${intro.id}/feedback`, f), "Thank you. Saved.").then(reload);
  const box = (k, l) => html`<label class="row" style="font-weight:500;margin:0"><input type="checkbox" style="width:auto" checked=${f[k]} onChange=${(e) => setF({ ...f, [k]: e.target.checked })} /> ${l}</label>`;
  return html`<div style="margin-top:10px"><h3>How did it go?</h3><div class="row">${box("conversed", "We talked")}${box("met", "We met")}${box("collaborated", "We worked on something")}
    <select aria-label="Rating" style="width:auto" value=${f.rating || ""} onChange=${(e) => setF({ ...f, rating: e.target.value ? Number(e.target.value) : null })}><option value="">Rate it</option>${[1, 2, 3, 4, 5].map((n) => html`<option value=${n}>${n} / 5</option>`)}</select></div>
    <div class="row" style="margin-top:8px">${box("use_for_learning", "Use this to improve matching (needs outcome learning on in Privacy)")}<span class="spacer"></span><button class="small primary" onClick=${save}>Save feedback</button></div></div>`;
}

// A first message drafted from the reasons for the introduction. The member edits and sends it
// themselves; Social Print never writes to anyone on their behalf.
function Opener({ o }) {
  const [text, setText] = useState(o.text);
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast("Copied."); } catch { toast("Select the text and copy it.", true); } };
  return html`<div class="note" style="margin-top:10px"><b>Not sure how to start?</b>
    <textarea aria-label="Suggested first message" rows="4" style="margin-top:6px" value=${text} onInput=${(e) => setText(e.target.value)}></textarea>
    <div class="row between" style="margin-top:6px"><small>${o.note}</small><button class="small" onClick=${copy}>Copy</button></div></div>`;
}

// Report someone you were introduced to. Private: they are never told.
function Report({ meta, person, reload }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("unwanted_advances");
  const [detail, setDetail] = useState("");
  const send = () => act(() => post(`/people/${person.id}/report`, { reason, detail })).then((r) => { if (r) { toast(r.message); setOpen(false); reload(); } });
  if (!open) return html`<div style="margin-top:8px"><button class="small ghost" onClick=${() => setOpen(true)}>Report ${person.display_name}</button></div>`;
  return html`<div class="note" style="margin-top:8px"><b>Report ${person.display_name}</b>
    <p class="muted" style="margin:.2rem 0 .5rem">They are not told. You will not be matched with them again. Threats and suspected minors pause their account straight away.</p>
    <select aria-label="Reason" value=${reason} onChange=${(e) => setReason(e.target.value)}>${Object.entries(meta.report_reasons || {}).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>
    <textarea aria-label="What happened (optional)" rows="2" placeholder="What happened (optional, kept private)" style="margin-top:6px" value=${detail} onInput=${(e) => setDetail(e.target.value)}></textarea>
    <div class="row" style="margin-top:6px"><button class="small primary" onClick=${send}>Send report</button><button class="small" onClick=${() => setOpen(false)}>Cancel</button></div></div>`;
}

function FollowUps({ meta, reload }) {
  const s = useLoad(() => get("/follow-ups"));
  const [learn, setLearn] = useState(false);
  const answer = (f, in_touch, valuable) => act(() => post(`/follow-ups/${f.id}`, { in_touch, valuable, use_for_learning: learn }), "Thank you. Only you can see your answer.").then(() => { s.reload(); reload(); });
  const d = s.data || [];
  const demo = meta.demo_mode ? html`<div class="row" style="margin-top:8px"><small>Demo: follow-ups normally arrive after a week, a month and six months.</small>
    ${["1w", "1m", "6m"].map((st) => html`<button class="small" onClick=${() => act(() => post("/demo/advance-follow-ups", { stage: st })).then((r) => { if (r) toast(`${r.due_now} follow-up(s) made due`); s.reload(); })}>Ask the ${st} question now</button>`)}</div>` : null;
  if (!d.length) return demo ? html`<div class="card tight">${demo}</div>` : null;
  return html`<div class="card"><h2>Looking back</h2>
    <p class="muted">Whether an introduction was accepted says little. Whether it is still worth something later is what Social Print is judged on. Your answers are private.</p>
    ${d.map((f) => html`<div style="padding:8px 0;border-bottom:1px solid var(--line)"><b>${f.title}: ${f.other.display_name}</b>
      <div class="row" style="margin-top:6px"><button class="small primary" onClick=${() => answer(f, true, true)}>Still in touch, still valuable</button>
        <button class="small" onClick=${() => answer(f, true, false)}>In touch, but not much in it</button>
        <button class="small" onClick=${() => answer(f, false, false)}>It faded</button>
        <button class="small" onClick=${() => act(() => api("DELETE", `/follow-ups/${f.id}`)).then(s.reload)}>Skip</button></div></div>`)}
    <label class="row" style="font-weight:500;margin-top:8px"><input type="checkbox" style="width:auto" checked=${learn} onChange=${(e) => setLearn(e.target.checked)} /> Use my answers to improve matching (needs outcome learning on in Privacy)</label>
    ${demo}</div>`;
}

export function Introductions({ meta, onChange }) {
  const s = useLoad(() => get("/introductions"));
  const reload = () => { s.reload(); onChange && onChange(); };
  const respond = (i, accept) => act(() => post(`/introductions/${i.id}/respond`, { accept }), accept ? "Recorded." : "Declined. They are not told.").then(reload);
  const d = s.data || [];
  const groups = [["awaiting_you", "Waiting for you"], ["mutual", "Introduced"], ["awaiting_them", "Waiting for them"], ["you_declined", "Declined by you"], ["closed", "Closed"]];
  return html`<${Loading} state=${s}>
    <h1>Introductions</h1>
    <p class="lead">Both people decide privately. Contact details are shared only when both say yes. If someone declines, the other person is never told: the request simply lapses.</p>
    ${meta.demo_mode ? html`<div class="card tight row between"><span><b>Demo:</b> the other members are synthetic and will not answer on their own.</span>
      <span class="row"><button onClick=${() => act(() => post("/demo/cycle")).then((r) => { if (r) toast(`Weekly cycle: ${r.proposed} introductions proposed across the network (${r.explored} exploratory); ${r.decisions.better_to_wait ?? 0} pairs held back to wait`); reload(); })}>Run this week's cycle</button>
      <button onClick=${() => act(() => post("/demo/simulate-responses")).then((r) => { if (r) toast(`${r.answered} synthetic member(s) answered, ${r.accepted} said yes` + (r.opened ? `; ${r.opened} opened their full profile back` : "")); reload(); })}>Let synthetic members answer</button></span></div>` : null}
    <${FollowUps} meta=${meta} reload=${reload} />
    ${d.length ? groups.map(([key, label]) => { const items = d.filter((i) => i.state === key); return items.length ? html`<h2 style="margin-top:18px">${label} (${items.length})</h2>
      <div class="grid two">${items.map((i) => html`<div class="card">
        <div class="row between" style="align-items:flex-start"><${Person} p=${i.other} /><span class=${"tag " + STATE[i.state][1]}>${STATE[i.state][0]}</span></div>
        <${Explanation} e=${i.reason} compact=${i.state !== "awaiting_you"} />
        ${i.state === "awaiting_you" ? html`<div class="row" style="margin-top:12px"><button class="primary" onClick=${() => respond(i, true)}>Yes, introduce us</button><button onClick=${() => respond(i, false)}>No thanks</button>
          <small>Expires ${when(i.expires_at)}</small></div>` : null}
        ${i.state === "mutual" ? html`<div class="note" style="margin-top:10px">You are introduced. Reach them at <b>${i.contact.email}</b></div>${i.opener ? html`<${Opener} o=${i.opener} />` : null}
          <${TheirPrint} d=${{ person: i.other, profile: i.profile }} width=${280} height=${350} />
          <${ProfileSlice} p=${i.profile} person=${i.other} reload=${reload} /><${Feedback} intro=${i} reload=${reload} />` : null}
        ${i.state === "mutual" || i.state === "awaiting_you" ? html`<${Report} meta=${meta} person=${i.other} reload=${reload} />` : null}
      </div>`)}</div>` : null; }) : html`<div class="card empty">Nothing here yet. Ask for an introduction from Matches or run a mission.</div>`}
  <//>`;
}

// ---- Network ---------------------------------------------------------------------------------
function EgoGraph({ ego, onPick }) {
  const people = ego.nodes.filter((n) => n.kind === "person");
  if (!people.length) return html`<div class="empty">No connections yet.</div>`;
  const me = people[0];
  const direct = people.filter((n) => n.id !== me.id && n.degree !== 2);
  const second = people.filter((n) => n.degree === 2);
  const W = 760, H = 460, cx = W / 2, cy = H / 2, pos = { [me.id]: [cx, cy] };
  direct.forEach((n, i) => { const a = (2 * Math.PI * i) / Math.max(direct.length, 1) - Math.PI / 2; pos[n.id] = [cx + 150 * Math.cos(a), cy + 120 * Math.sin(a)]; });
  // Second-degree people sit on the outer ring, near the connection that leads to them.
  const bridgeOf = {}; ego.edges.forEach((e) => { if (pos[e.source] && e.target !== me.id && !pos[e.target]) (bridgeOf[e.target] = bridgeOf[e.target] || []).push(e.source); });
  const angle = (id) => Math.atan2(pos[id][1] - cy, (pos[id][0] - cx) * 0.8);
  second.map((n) => ({ n, a: bridgeOf[n.id] ? angle(bridgeOf[n.id][0]) : 0 })).sort((x, y) => x.a - y.a)
    .forEach(({ n }, i, arr) => { const a = (2 * Math.PI * i) / arr.length - Math.PI; pos[n.id] = [cx + 330 * Math.cos(a), cy + 200 * Math.sin(a)]; });
  const edges = ego.edges.filter((e) => pos[e.source] && pos[e.target]);
  const short = (s) => (s || "").split(" ")[0];
  return html`<svg class="graph" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label=${`Your network: ${direct.length} direct connections and ${second.length} people one introduction away`}>
    ${edges.map((e) => html`<line class=${"edge" + (e.status === "via_consent" ? " second" : "")} x1=${pos[e.source][0]} y1=${pos[e.source][1]} x2=${pos[e.target][0]} y2=${pos[e.target][1]} stroke-width=${e.status === "via_consent" ? 1 : 1.6} />`)}
    ${people.filter((n) => pos[n.id]).map((n) => html`<g style="cursor:pointer" onClick=${() => n.id !== me.id && onPick(n.id)} tabindex=${n.id === me.id ? -1 : 0} role="button" aria-label=${n.label}
        onKeyDown=${(ev) => ev.key === "Enter" && n.id !== me.id && onPick(n.id)}>
      <circle cx=${pos[n.id][0]} cy=${pos[n.id][1]} r=${n.id === me.id ? 16 : n.degree === 2 ? 7 : 11} fill=${n.id === me.id ? "var(--accent)" : n.degree === 2 ? "var(--accent-2)" : "var(--said)"} opacity=${n.degree === 2 ? 0.75 : 1} />
      <text x=${pos[n.id][0]} y=${pos[n.id][1] + (n.id === me.id ? 30 : n.degree === 2 ? 19 : 24)} text-anchor="middle">${n.id === me.id ? "You" : short(n.label)}</text></g>`)}
  </svg>`;
}

export function Network() {
  const s = useLoad(() => get("/graph"));
  const ins = useLoad(() => get("/insights"));
  const [open, setOpen] = useState(null);
  const d = s.data;
  const mine = d ? d.ego.edges.filter((e) => e.source === d.ego.nodes[0]?.id && !["KNOWS"].includes(e.type)) : [];
  const label = Object.fromEntries((d ? d.ego.nodes : []).map((n) => [n.id, n.label]));
  const byType = {}; mine.forEach((e) => (byType[e.type] = byType[e.type] || []).push(e));
  return html`<${Loading} state=${s}>${d ? html`
    <h1>Network</h1>
    <p class="lead">Your part of the compatibility graph: who you are connected to, and who is one introduction away through connections that allow it.</p>
    ${!d.path_discovery ? html`<div class="note">Path discovery is off, so your connections are not used to find introduction paths for you or anyone else. You can turn it on in Privacy.</div>` : null}
    ${open ? html`<${PersonPanel} id=${open} onClose=${() => setOpen(null)} />` : null}
    <div class="card"><${EgoGraph} ego=${d.ego} onPick=${setOpen} />
      <div class="legend"><span><svg width="12" height="12"><circle cx="6" cy="6" r="6" fill="var(--said)"/></svg> Direct connection</span>
        <span><svg width="12" height="12"><circle cx="6" cy="6" r="5" fill="var(--accent-2)"/></svg> One introduction away (through a consenting connection)</span><span>Select a person to open their shareable profile.</span></div></div>
    <div class="grid two">
      <div class="card"><h2>What the graph holds about you</h2>${Object.keys(byType).length ? Object.entries(byType).map(([t, es]) => html`<h3>${title(t.toLowerCase())}</h3>
        <div>${es.map((e) => html`<span class=${"chip plain s-" + e.status}>${title(label[e.target] || e.target)}</span>`)}</div>`) : html`<p class="muted">Nothing yet.</p>`}</div>
      <div class="card"><h2>Opportunity radar</h2><p class="muted">People whose stated needs are covered by what you offer.</p>
        ${ins.data && ins.data.opportunity_radar.length ? ins.data.opportunity_radar.map((r) => html`<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--line)"><${Person} p=${r.person} />
          <span><span class="tag ok">covers ${pct(r.they_need_what_you_offer)}% of their needs</span> <button class="small" onClick=${() => setOpen(r.person.id)}>View</button></span></div>`) : html`<p class="muted">Nothing right now.</p>`}
        ${d.community_interests ? html`<hr/><h3>Popular in the network</h3><div>${d.community_interests.top.map(([k, v]) => html`<span class="chip plain">${k} · ~${v}</span>`)}</div><small>${d.community_interests.note}</small>` : null}</div>
    </div>
    ${ins.data && ins.data.network ? html`<div class="card"><h2>Whole graph (demo view)</h2><div class="row">${Object.entries(ins.data.network.nodes).map(([k, v]) => html`<span class="chip plain">${v} ${k} nodes</span>`)}
      ${Object.entries(ins.data.network.edges).map(([k, v]) => html`<span class="chip plain">${v} ${k}</span>`)}<span class="chip plain">${ins.data.network.hyperedges} group hyperedges</span></div></div>` : null}
  ` : null}<//>`;
}

// ---- Search ----------------------------------------------------------------------------------
export function Search() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null);
  const run = async (query) => {
    const t = (query || q).trim();
    if (t.length < 2) return;
    setQ(t); setBusy(true);
    const r = await act(() => get("/search?q=" + encodeURIComponent(t)));
    setBusy(false); if (r) setRes(r);
  };
  const intro = (m) => act(() => post(`/matches/${m.person.id}/introduce`), "Request recorded. They decide privately.").then(() => run());
  return html`<h1>Search</h1>
    <p class="lead">Describe who you are looking for. You only find people who chose to be discoverable, through things they chose to share. Searching contacts nobody.</p>
    <form class="card" onSubmit=${(e) => { e.preventDefault(); run(); }}>
      <div class="row inline"><input aria-label="Search" value=${q} onInput=${(e) => setQ(e.target.value)} placeholder="e.g. designers in Berlin who like climbing" /><button class="primary" disabled=${busy}>Search</button></div>
      <div style="margin-top:10px">${["people into jazz", "engineers who know rust", "someone who can help with fundraising", "designers who like hiking"].map((x) => html`<button type="button" class="small" style="margin:0 6px 6px 0" onClick=${() => run(x)}>${x}</button>`)}</div></form>
    ${open ? html`<${PersonPanel} id=${open} onClose=${() => setOpen(null)} />` : null}
    ${res ? html`<p class="muted">Understood as: ${res.interpreted.skills.length ? html`skills <b>${res.interpreted.skills.join(", ")}</b> ` : null}${res.interpreted.topics.length ? html`interests <b>${res.interpreted.topics.join(", ")}</b> ` : null}
        ${res.interpreted.city ? html`in <b>${res.interpreted.city}</b> ` : null}${res.interpreted.near_me ? "near you " : ""}· ${res.matched_people} people match <span class="tag">${res.interpreted.interpreted_by}</span></p>
      ${res.note ? html`<div class="note">${res.note}</div>` : null}
      ${res.results.length ? html`<div class="grid two">${res.results.map((m) => html`<${MatchCard} m=${m} onIntro=${() => intro(m)} onOpen=${() => setOpen(m.person.id)} />`)}</div>` : html`<div class="card empty">No one to show for this.</div>`}` : null}`;
}

// ---- Privacy ---------------------------------------------------------------------------------
function Credentials() {
  const me = useLoad(() => get("/me"));
  const [picked, setPicked] = useState([]);
  const [cred, setCred] = useState(null);
  const [disclose, setDisclose] = useState([]);
  const [checked, setChecked] = useState(null);
  const items = me.data ? Object.values(me.data.attributes).flat().filter((a) => a.review !== "pending" && ["skill", "interest", "profession", "project"].includes(a.dimension)) : [];
  const toggle = (list, set, v) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const issue = async () => { const r = await act(() => post("/credentials/issue", { attribute_ids: picked })); if (r) { setCred(r); setDisclose(r.claims.slice(0, 1)); setChecked(null); } };
  const verify = async () => {
    const p = await act(() => post("/credentials/present", { credential: cred.credential, disclose }));
    if (p) setChecked({ presentation: p.presentation, result: await act(() => post("/credentials/verify", { presentation: p.presentation })) });
  };
  return html`<div class="card"><h2>Portable identity (prototype)</h2>
    <p class="muted">Take parts of your Social Print elsewhere. Social Print signs a credential over items you pick; you then reveal any subset to someone else, who can check the signature without contacting Social Print and without seeing the rest. Built on SD-JWT selective disclosure and a did:key issuer.</p>
    <h3>1. Pick items to include</h3><div>${items.slice(0, 24).map((a) => html`<button class=${"small" + (picked.includes(a.id) ? " primary" : "")} aria-pressed=${picked.includes(a.id)} style="margin:0 6px 6px 0" onClick=${() => toggle(picked, setPicked, a.id)}>${a.label}</button>`)}</div>
    <button class="primary" disabled=${!picked.length} onClick=${issue}>Issue credential</button>
    ${cred ? html`<h3 style="margin-top:14px">2. Choose what to reveal</h3><div>${cred.claims.map((c) => html`<button class=${"small" + (disclose.includes(c) ? " primary" : "")} aria-pressed=${disclose.includes(c)} style="margin:0 6px 6px 0" onClick=${() => toggle(disclose, setDisclose, c)}>${c}</button>`)}</div>
      <button onClick=${verify}>Present and verify as a third party</button><small style="display:block;margin-top:6px">Issuer: <code>${cred.issuer.slice(0, 36)}…</code></small>` : null}
    ${checked && checked.result ? html`<h3 style="margin-top:14px">3. What the other party sees</h3>
      <div class="note">Signature valid · issuer ${checked.result.trusted_issuer ? "is this Social Print" : "unknown"} · ${Object.keys(checked.result.claims).length} item(s) revealed, ${checked.result.undisclosed} kept hidden</div>
      <table><tbody>${Object.entries(checked.result.claims).map(([k, v]) => html`<tr><td><b>${k}</b></td><td>${title(v.status)} <small>(source: ${v.source})</small></td></tr>`)}</tbody></table>
      <details><summary>Raw presentation</summary><pre class="box">${checked.presentation}</pre></details>` : null}</div>`;
}

export function Privacy({ meta, onSignOut }) {
  const c = useLoad(() => get("/privacy/consent"));
  const log = useLoad(() => get("/privacy/audit?limit=60"));
  const mem = useLoad(() => get("/memory"));
  const [confirmEmail, setConfirmEmail] = useState("");
  const [note, setNote] = useState("");
  const set = (scope, granted) => act(() => api("PUT", "/privacy/consent", { scope, granted })).then(() => { c.reload(); log.reload(); });
  const scopes = c.data || {};
  const dims = [...new Set(Object.keys(scopes).filter((k) => k.startsWith("category:")).map((k) => k.split(":")[1]))];
  const sources = [...new Set(Object.keys(scopes).filter((k) => k.startsWith("source:")).map((k) => k.split(":")[1]))];
  const download = async () => {
    const data = await act(() => get("/privacy/export"));
    if (!data) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = "socialbrain-export.json"; a.click(); URL.revokeObjectURL(a.href); log.reload();
  };
  const remove = async () => { if (await act(() => api("DELETE", "/privacy/account", { confirm_email: confirmEmail }))) { toast("Your account and data were deleted."); onSignOut(); } };
  return html`<${Loading} state=${c}>
    <h1>Privacy and control</h1>
    <p class="lead">You decide what is used, what is shown, and what is kept. Changes apply immediately and are written to your access history.</p>
    <div class="grid two">
      <div class="card"><h2>What Social Print may do</h2><div class="stack">${Object.entries(meta.consent_descriptions || {}).map(([k, v]) => html`<div class="row" style="flex-wrap:nowrap;align-items:flex-start">
        <${Switch} label=${v} checked=${!!scopes[k]} onChange=${(g) => set(k, g)} /><div>${v}</div></div>`)}</div></div>
      <div class="card"><h2>By kind of information</h2><div class="scroll"><table><thead><tr><th>Kind</th><th>Use for matching</th><th>May be shown to a match</th></tr></thead><tbody>
        ${dims.map((d) => html`<tr><td><b>${title(d)}</b></td><td><${Switch} label=${`Use ${d} for matching`} checked=${!!scopes[`category:${d}:matching`]} onChange=${(g) => set(`category:${d}:matching`, g)} /></td>
          <td><${Switch} label=${`Show ${d} to matches`} checked=${!!scopes[`category:${d}:sharing`]} onChange=${(g) => set(`category:${d}:sharing`, g)} /></td></tr>`)}</tbody></table></div>
        ${sources.length ? html`<small>Per-source permissions (${sources.join(", ")}) are on the Sources page, next to each source.</small>` : null}</div>
    </div>
    <div class="card"><div class="row between"><h2 style="margin:0">Access history</h2>
      ${log.data ? html`<span class=${"tag " + (log.data.chain_intact ? "ok" : "bad")} title="Each entry includes a hash of the previous one, so removing or editing an entry is detectable">${log.data.chain_intact ? "Tamper check passed" : "Tamper check FAILED"}</span>` : null}</div>
      <p class="muted">Every read and action involving your data, by you, by an agent, or by the system.</p>
      <div class="scroll" style="max-height:320px;overflow-y:auto"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead><tbody>
        ${((log.data && log.data.events) || []).map((e) => html`<tr><td style="white-space:nowrap">${when(e.at)}</td><td>${e.actor}</td><td><code>${e.action}</code></td>
          <td><small>${[e.resource && e.resource.length < 30 ? e.resource : "", ...Object.entries(e.detail || {}).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)].filter(Boolean).join(" · ")}</small></td></tr>`)}</tbody></table></div></div>
    <div class="grid two">
      <div class="card"><h2>What the agents remember</h2><p class="muted">Everything the memory agent holds. Remove anything.</p>
        ${(mem.data || []).map((m) => html`<div class="row between" style="padding:5px 0;border-bottom:1px solid var(--line)"><span>${m.text} <small>(${m.source})</small></span>
          <button class="small" onClick=${() => act(() => api("DELETE", `/memory/${m.id}`)).then(mem.reload)}>Forget</button></div>`)}
        <form class="row inline" style="margin-top:10px" onSubmit=${(e) => { e.preventDefault(); note.trim() && act(() => post("/memory", { text: note })).then(() => { setNote(""); mem.reload(); }); }}>
          <input aria-label="Something to remember" placeholder="Something you want remembered" value=${note} onInput=${(e) => setNote(e.target.value)} /><button>Remember</button></form></div>
      <div class="card"><h2>Your data</h2>
        <p><button onClick=${download}>Download everything (JSON)</button></p>
        <p><button onClick=${() => act(() => post("/privacy/rotate-key")).then((r) => r && toast(`New encryption key in use (version ${r.key_version}); stored records re-encrypted`))}>Rotate my encryption key</button><br/>
          <small>Raw source records and tokens are encrypted with a key that belongs to your account alone.</small></p>
        <hr/><h3 style="color:var(--danger)">Delete account</h3>
        <p class="muted"><small>Removes your profile, connections, sources and history, and destroys your encryption key so that any leftover copy is unreadable. This cannot be undone.</small></p>
        <div class="row inline"><input aria-label="Type your email to confirm" placeholder="Type your email to confirm" value=${confirmEmail} onInput=${(e) => setConfirmEmail(e.target.value)} /><button class="danger" disabled=${!confirmEmail} onClick=${remove}>Delete everything</button></div></div>
    </div>
    <${Credentials} />
  <//>`;
}

// ---- Evidence --------------------------------------------------------------------------------
const METHOD = { random: "Random", popularity: "Most popular", jaccard: "Shared interests (baseline)", embedding: "Profile similarity", hybrid_one_way: "Social Print, one-sided", hybrid: "Social Print, reciprocal" };

export function Evidence() {
  const s = useLoad(() => get("/benchmark"));
  const ins = useLoad(() => get("/insights"));
  const d = s.data;
  if (d && d.available === false) return html`<h1>Evidence</h1><div class="card empty">${d.note}</div>`;
  const max = d ? Math.max(...Object.values(d.methods).map((m) => m["mv@k"].mean)) : 1;
  const base = d ? d.methods.jaccard["mv@k"].mean : 1;
  return html`<${Loading} state=${s}>${d ? html`
    <h1>Evidence</h1>
    <p class="lead">Does this beat a simple interest-based recommender? Measured on synthetic populations with a hidden ground truth the engine never sees.</p>
    <div class="banner"><b>Read this first.</b> These numbers come from a simulation whose "true" compatibility was written by the same author as the engine. They show the system works as designed and beats simple baselines under those assumptions. They do not show that real people get value. Only the study with real, consenting users can show that.</div>
    <div class="card"><h2>Mutual value of the top ${d.k} suggestions</h2>
      <p class="muted">Average hidden two-way value of the people each method suggests (0 to 1). ${d.n} synthetic members, ${d.seeds.length} independent populations not used for tuning.</p>
      ${Object.entries(d.methods).map(([k, v]) => html`<div class=${"bar-row" + (k === "hybrid" ? " hl" : "")}><span>${METHOD[k] || k}</span><div class="meter"><i style=${`width:${(v["mv@k"].mean / max) * 100}%`}></i></div><b>${v["mv@k"].mean.toFixed(3)}</b></div>`)}
      <p style="margin-top:10px">The reciprocal engine reaches <b>${(d.methods.hybrid["mv@k"].mean / base).toFixed(1)}×</b> the mutual value of shared-interest matching.</p>
      <div class="scroll"><table><thead><tr><th>Method</th><th class="num">Mutual value</th><th class="num">Ranking quality (nDCG)</th><th class="num">One-sided share</th><th class="num">Members reached</th><th class="num">Concentration (Gini)</th></tr></thead><tbody>
        ${Object.entries(d.methods).map(([k, v]) => html`<tr><td>${METHOD[k] || k}</td>${["mv@k", "ndcg@k", "onesided", "coverage", "gini"].map((m) => html`<td class="num">${v[m].mean.toFixed(3)} <small>±${v[m].std.toFixed(3)}</small></td>`)}</tr>`)}</tbody></table></div>
      <small>One-sided share: suggestions that are good for one person and poor for the other. Members reached: share of members who appear in someone's top ${d.k}. Concentration: 0 means attention is spread evenly, 1 means a few people get all of it.</small></div>
    ${d.selection ? html`<div class="card"><h2>Choosing introductions for the whole network</h2>
      <p class="muted">Each member can handle three introductions. Which pairs should be made? Optimisation (CP-SAT) against picking the highest scores first.</p>
      <div class="scroll"><table><thead><tr><th>Strategy</th><th class="num">Introductions made</th><th class="num">Expected successes</th><th class="num">Members with at least one</th></tr></thead><tbody>
        ${[["jaccard_greedy", "Shared interests, best first"], ["hybrid_greedy", "Social Print scores, best first"], ["hybrid_optimized", "Social Print scores, optimised"]].map(([k, l]) => html`<tr><td>${l}</td>
          <td class="num">${d.selection[k].introductions.toFixed(0)}</td><td class="num">${d.selection[k].expected_successes.toFixed(1)}</td><td class="num">${d.selection[k].members_with_intro.toFixed(0)} / ${d.selection[k].members_total.toFixed(0)}</td></tr>`)}</tbody></table></div></div>` : null}
    <div class="grid two">
      ${d.learning && d.learning.trained ? html`<div class="card"><h2>Learning from outcomes</h2>
        <p class="muted">A small model trained on ${d.learning.train_examples} simulated introduction outcomes in one population, tested on a different one.</p>
        <div class="bar-row"><span>Engine alone</span><div class="meter"><i style=${`width:${d.learning.engine["mv@k"] * 100}%`}></i></div><b>${d.learning.engine["mv@k"].toFixed(3)}</b></div>
        <div class="bar-row hl"><span>Engine + learned</span><div class="meter"><i style=${`width:${d.learning.engine_plus_learned["mv@k"] * 100}%`}></i></div><b>${d.learning.engine_plus_learned["mv@k"].toFixed(3)}</b></div>
        <small>This is Social Print's own data: it exists whatever happens to any external platform. Only outcomes from people who opted in are used.</small></div>` : null}
      ${d.resilience ? html`<div class="card"><h2>If a platform disappears</h2>
        <p class="muted">Worst case: the provider shuts down and everything derived from it must be purged. Share of matching quality that remains.</p>
        ${Object.entries(d.resilience.scenarios).map(([k, v]) => html`<div class="bar-row"><span>${title(k)}</span><div class="meter"><i style=${`width:${Math.min(100, v.retained * 100)}%`}></i></div><b>${Math.round(v.retained * 100)}%</b></div>`)}
        ${d.resilience.sparse_native_profiles ? html`<p style="margin-top:10px"><small>For members who state only a third as much about themselves, losing every external source leaves <b>${Math.round(d.resilience.sparse_native_profiles["no external source at all"].retained * 100)}%</b>
          (mutual value ${d.resilience.sparse_native_profiles["all sources available"]["mv@k"].toFixed(3)} → ${d.resilience.sparse_native_profiles["no external source at all"]["mv@k"].toFixed(3)}).</small></p>` : null}
        <div class="caveat">The other side of this result: in this simulation external sources add only a few percent. Native identity and stated intent carry almost all of the value. Whether connectors earn their cost and risk for real users is an open question for the study.</div></div>` : null}
    </div>
    ${ins.data && ins.data.funnel ? html`<div class="card"><h2>Live funnel in this instance</h2><p class="muted">The numbers the real-user study will be judged on. Here they reflect demo activity only.</p>
      <div class="scroll"><table><thead><tr><th>Engine</th><th class="num">Proposed</th><th class="num">Mutual yes</th><th class="num">Talked</th><th class="num">Met</th><th class="num">Mean rating</th></tr></thead><tbody>
        ${Object.entries(ins.data.funnel).map(([k, v]) => html`<tr><td>${k}</td><td class="num">${v.proposed}</td><td class="num">${v.mutual}</td><td class="num">${v.conversed}</td><td class="num">${v.met}</td><td class="num">${v.mean_rating ?? "—"}</td></tr>`)}</tbody></table></div>
      ${ins.data.learning ? html`<small>Outcome model: ${ins.data.learning.note}</small>` : null}</div>` : null}
  ` : null}<//>`;
}
