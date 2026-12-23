import { esc, morph } from './dom.js';
import { connect, local } from './net.js';
import qrcode from './qrcode.mjs';
import * as snd from './sound.js';

const $ = (id) => document.getElementById(id);
const app = $('app'), bar = $('bar'), text = $('text'), num = $('num'), toast = $('toast'), root = document.documentElement;
const { sfx } = snd;

/* ---------- names and colours ---------- */
const COLOUR = ['#49b3f0', '#ff9a2e', '#7fd058', '#ff6b5b', '#ffd02b', '#b79bff', '#72d3cb', '#ff9ccb', '#e9dcc3', '#b9c1c8'];
const ROUND = {
  grab: { ar: 'إلحق', name: 'El7a2!', say: 'One question, many answers. <b>Type as many as you can.</b> The first team to type an answer <b>keeps it</b>. Rare answers are worth more.', solo: 'One question, many answers. <b>Type as many as you can.</b> Rare answers are worth more.' },
  emoji: { ar: 'شوف وقول', name: 'Shoof w 2ool', say: 'The emojis together make <b>one name</b>: a film, a song, a food, a place. The <b>fastest team</b> gets 100, then 75, 50 and 25.', solo: 'The emojis together make <b>one name</b>: a film, a song, a food, a place. The <b>faster</b> you are, the more you get.' },
  brain: { ar: 'نفس الدماغ', name: 'Nafs el dema8', say: 'Same brain. No talking! Type the <b>same thing as your partner</b> and you get 100.', each: 'Same brain. No talking! Type what you think <b>everyone else</b> is typing. 25 for each person who matches you.' },
  last: { ar: 'مين فاضل؟', name: 'Meen fadel?', say: 'Each team types <b>one new answer every turn</b>, for 20 points. Too slow and you’re out. The last team left gets 100 more.', solo: 'Type <b>one answer</b> you haven’t used yet. The time gets shorter and shorter. How long can you last?' },
  near: { ar: 'بالظبط', name: 'Belzabt', say: 'The answer is a number. The <b>closest team</b> gets 100 and 2nd gets 50. Exactly right is 50 more.', two: 'The answer is a number. The <b>closest team</b> gets 100. Exactly right is 50 more.', solo: 'The answer is a number. The <b>closer</b> you are, the more you get.' },
  final: { ar: 'الفاينال', name: 'El final', say: 'Like the first round, but a full minute and <b>everything is worth double</b>.' },
};
const ORD = ['1st', '2nd', '3rd'];
const ord = (n) => ORD[n - 1] ?? `${n}th`;

/* ---------- what this phone remembers ---------- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(`el7a2:${k}`)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(`el7a2:${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
let key = load('key', '');
if (!/^[a-z0-9]{24}$/.test(key)) { key = Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => (n % 36).toString(36)).join(''); save('key', key); }

const query = new URLSearchParams(location.search);
const today = () => { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
/** ?c=items&s=score&n=name: somebody's solo game to beat. */
const dare = (() => {
  const c = query.get('c'), s = Number(query.get('s'));
  if (!c || !/^[0-9a-z.]{3,120}$/.test(c) || !(s >= 0 && s < 1e5)) return null;
  return { picks: c.split('.').map((x) => parseInt(x, 36)), score: s, name: (query.get('n') ?? '').slice(0, 12) || 'Your friend' };
})();
const ui = { at: dare ? 'dare' : 'home', name: load('name', ''), code: (query.get('g') ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4), sheet: '', qr: false, moved: -1, solo: null, lost: false, busy: false };
if (ui.code.length === 4 && !dare) ui.at = 'name';

let view = null, conn = null, offset = 0, wake = null;
const now = () => Date.now() + offset;

/* ---------- small pieces ---------- */
const btn = (label, act, { cls = 'big', off = false, k = act, ...data } = {}) => `<button type="button" class="${cls}" data-k="${k}" data-act="${act}"${Object.entries(data).map(([a, b]) => ` data-${a}="${esc(b)}"`).join('')}${off ? ' disabled' : ''}>${label}</button>`;
const T = (c) => view.teams.find((t) => t.c === c);
const names = (c) => { const t = T(c); return t ? t.who.map((w) => `<bdi${w.on ? '' : ' class="off"'}>${esc(w.name)}</bdi>`).join(' &amp; ') || 'Nobody' : 'Nobody'; };
const tag = (c, extra = '', cls = '') => `<span class="tag ${cls}" style="--c:${COLOUR[c]}"><span>${names(c)}</span>${extra}</span>`;
const person = (id) => `<bdi>${esc(view.teams.flatMap((t) => t.who).find((w) => w.id === id)?.name ?? '')}</bdi>`;
const num3 = (n) => Number(n).toLocaleString('en-US');
const mine = () => view.me?.c;
const left = () => (view.paused ? view.paused : Math.max(0, view.ends - now()));
const CAR = [
  '<path d="M4 30v-8q0-4 5-5l9-2 9-9q2-2 5-2h16q4 0 6 3l7 9 9 2q4 1 4 5v7z"/><path class="g" d="M25 15l6-6h8v6zM43 9h6q2 0 3 1l4 5H43z"/>',
  '<path d="M4 30V8q0-4 4-4h52q5 0 7 5l5 11q2 3 2 6v4z"/><path class="g" d="M10 9h11v8H10zM25 9h11v8H25zM40 9h10v8H40zM54 9h5q2 0 3 2l3 6H54z"/>',
  '<path d="M8 30V15Q8 4 20 4h24q8 0 12 8l5 9q5 1 5 6v3z"/><path class="g" d="M15 17q0-8 6-8h8v12H15zM34 9h9q5 0 8 6l3 6H34z"/>',
];
const car = (c) => `<svg viewBox="0 0 78 40" style="--c:${COLOUR[c]}" aria-hidden="true"><style>.b path{fill:var(--c);stroke:#16181c;stroke-width:2.5;stroke-linejoin:round}.b .g{fill:#eaf4fa;stroke-width:2}</style><g class="b">${CAR[c % 3]}</g><g fill="#f7f7f4" stroke="#16181c" stroke-width="5"><circle cx="20" cy="31" r="5"/><circle cx="59" cy="31" r="5"/></g></svg>`;
const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="4" r="2.6"/><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="20" r="2.6"/></svg>';
const menu = () => `<button type="button" class="dots" data-act="menu" aria-label="Menu">${DOTS}</button>`;
const clock = () => `<div class="top"><span class="secs" data-secs>${Math.ceil(left() / 1000)}</span><div class="time"><i></i></div>${menu()}</div>`;
const plate = (a, b) => `<div class="plate"><small dir="ltr"><span>EGYPT</span><span lang="ar">مصر</span></small><div><span>${a}</span><span lang="ar" dir="rtl">${b}</span></div></div>`;
let qrFor = '', qrSvg = '';
function qr(code) {
  if (qrFor !== code) {
    const q = qrcode(0, 'M');
    q.addData(`${location.origin}/?g=${code}`); q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    qrSvg = `<svg viewBox="-3 -3 ${n + 6} ${n + 6}" role="img" aria-label="QR code to join" shape-rendering="crispEdges"><path d="M-3-3h${n + 6}v${n + 6}h-${n + 6}z" fill="#fff"/><path d="${d}" fill="#16181c"/></svg>`;
    qrFor = code;
  }
  return `<span class="qr" data-keep="${code}">${qrSvg}</span>`;
}

/* ---------- before the game ---------- */
const before = {
  home: () => `<div class="mid">
      ${plate('١٠٠', 'ا ل ح ق')}
      <h1>El7a2!</h1>
      <p class="lead">A fast quiz for teams of two, everyone on their own phone. Type answers before the others do, then take their points.</p></div>
    <div class="road" aria-hidden="true">${[0, 1, 2, 3, 4].map((c, i) => `<span style="--i:${i};animation-delay:${-[0, 2.6, 4.9, 1.4, 5.2][i]}s;animation-duration:${[7, 7, 7, 5.6, 5.6][i]}s">${car(c)}</span>`).join('')}</div>
    <div class="foot">${btn('Start a game', 'host')}${btn('Join a game', 'join', { cls: 'big soft' })}${btn('Play alone', 'alone', { cls: 'big soft' })}
      <a class="link center" href="one.html">Only one phone? Play the one-phone game</a></div>`,
  name: () => `<div class="mid"><h1>Your name?</h1>
      <input id="name" data-k="name" class="field" data-keep="n" value="${esc(ui.name)}" maxlength="12" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="Your name">
      ${ui.code ? `<p class="lead">You’re joining game <b>${ui.code}</b>.</p>` : ''}</div>
    <div class="foot">${btn(ui.busy ? 'One second…' : ui.code ? 'Join' : 'Make the game', 'enter', { off: ui.busy })}${btn('Back', 'home', { cls: 'link' })}</div>`,
  code: () => `<div class="mid"><h1>Game code?</h1>
      <input id="code" data-k="code" class="field" data-keep="c" value="${esc(ui.code)}" maxlength="4" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="The four letters">
      <p class="lead">Four letters. They’re on the phone of whoever started the game.</p></div>
    <div class="foot">${btn('Next', 'code')}${btn('Back', 'home', { cls: 'link' })}</div>`,
  alone: () => {
    const d = load('daily', {}), best = load('best', 0);
    return `<div class="mid"><h1>Play alone</h1><p class="lead">Five rounds, about 4 minutes. Then send your score to a friend and see if they can beat it.</p>${best ? `<p class="lead">Your best is <b>${num3(best)}</b>.</p>` : ''}</div>
    <div class="foot">${d.day === today() ? `<p class="center">Today’s game: you got <b>${num3(d.score)}</b>. A new one comes tomorrow.</p>` : btn('Today’s game', 'daily')}${btn('Random game', 'random', { cls: `big${d.day === today() ? '' : ' soft'}` })}${btn('Back', 'home', { cls: 'link' })}</div>`;
  },
  dare: () => `<div class="mid"><h1>${esc(dare.name)} got ${num3(dare.score)}</h1><p class="lead">Can you beat that? You get exactly the same questions. It takes about 4 minutes.</p></div>
    <div class="foot">${btn(`Beat ${esc(dare.name)}`, 'accept')}${btn('Not now', 'home', { cls: 'link' })}</div>`,
  gone: () => `<div class="mid"><h1>Oops</h1><p class="lead">${esc(ui.why)}</p></div><div class="foot">${ui.again ? btn('Back to the game', 'again') : ''}${btn('Home', 'home', { cls: 'big soft' })}</div>`,
  wait: () => '<div class="mid"><h1>One second…</h1></div>',
};

/* ---------- the room before it starts ---------- */
function lobby() {
  const me = view.me, all = view.teams.flatMap((t) => t.who), n = all.length, pairs = view.mode === 'pairs';
  const free = pairs && me ? COLOUR.map((_, c) => c).find((c) => !T(c)) : undefined;
  const alone = view.teams.filter((t) => t.who.length === 1);
  const ready = view.teams.length > 1;
  return `<div class="row"><span class="me">${pairs ? 'Teams of two' : 'Everyone for themselves'}</span>${menu()}</div>
    ${ui.qr ? qr(ui.room) : `<div class="plate code"><small><span>EL7A2</span><span lang="ar">إلحق</span></small><strong>${[...ui.room].map((x) => `<span>${x}</span>`).join('')}</strong></div>`}
    <div class="two">${btn('Send the link', 'share', { cls: 'big soft' })}${btn(ui.qr ? 'Show the code' : 'Show a QR code', 'qr', { cls: 'big soft' })}</div>
    <p>${n < 2 ? 'Everyone opens the link on their own phone.' : pairs ? 'Sit next to your partner: <b>tap a team to move</b>.' : `${n} players.`}</p>
    <ul class="seats">${view.teams.map((t) => `<li data-k="t${t.c}">${btn(`<span>${names(t.c)}${pairs && t.who.length === 1 ? '<br><span style="opacity:.55;font-weight:600">needs a partner</span>' : ''}</span>`, 'sit', { cls: `pick${t.c === me?.c ? ' on' : ''}`, k: `s${t.c}`, c: t.c, off: !pairs || t.c === me?.c }).replace('class="', `style="--c:${COLOUR[t.c]}" class="`)}</li>`).join('')}
      ${free !== undefined && T(me.c)?.who.length > 1 ? `<li data-k="free">${btn('<span>New team</span>', 'sit', { cls: 'pick free', k: 'sf', c: free }).replace('class="', `style="--c:${COLOUR[free]}" class="`)}</li>` : ''}</ul>
    <div class="foot">${me?.boss ? `
      ${!ready && n > 1 ? `<p class="center">${n === 2 ? 'With 2 people, tap <b>Everyone solo</b>.' : 'You need at least two teams.'}</p>` : alone.length && pairs && ready ? `<p class="center">Someone has no partner. ${n > 10 ? 'They can tap a team to make a three.' : 'For a fair game, tap <b>Everyone solo</b>.'}</p>` : ''}
      ${all.filter((w) => !w.on).map((w) => btn(`${esc(w.name)} isn’t here. Remove them`, 'kick', { cls: 'link', k: `x${w.id}`, id: w.id })).join('')}
      <div class="two">${btn(pairs ? 'Everyone solo' : 'Teams of two', 'mode', { cls: 'big soft', off: n > 10 && pairs })}${btn('Mix the teams', 'mix', { cls: 'big soft', off: n < 3 || !pairs })}</div>
      ${btn(ready ? 'Start' : 'Waiting for players', 'start', { off: !ready })}` : `<p class="lead center">${esc(view.host)} starts the game when everyone is in.</p>`}</div>`;
}

/* ---------- the rounds ---------- */
function intro() {
  const k = view.kind, r = ROUND[k], q = view.q, lone = view.mode === 'each' || T(mine())?.who.length === 1, say = (view.solo && r.solo) || (lone && r.each) || (view.teams.length < 3 && r.two) || r.say;
  return `${clock()}<div class="mid">${plate('١٢٣٤٥٦٧٨٩'[view.r], r.ar)}<h1>${r.name}</h1><p class="lead">${view.mode === 'each' || view.solo ? say.replace(/first team/, 'first person').replace(/fastest team/, 'fastest person').replace(/closest team/, 'closest person').replace(/Each team types/, 'Everyone types').replace(/last team left/, 'last one left') : say}</p></div>
    <div class="foot">${q.set || !view.me ? `<p class="lead center">${view.solo ? 'Go!' : `${q.ready} of ${q.on} ready`}</p>` : `<p class="center">Round ${view.r + 1} of ${view.of}</p>${btn('I’m ready', 'ready')}`}</div>`;
}
function note() {
  const n = view.me?.note;
  if (!n) return '<p class="note"></p>';
  const t = n.text ? `“${esc(n.text)}”` : '', by = n.t !== undefined && n.t !== mine() ? tag(n.t) : '';
  const say = {
    yes: `<span>${esc(n.text ?? '')} <b>+${n.pts}</b></span>`, taken: `${esc(n.text ?? '')}: too late ${by}`, have: `You already have ${esc(n.text ?? '')}`, off: `${t} isn’t on the list`, which: `${t}: which one? Type more of it`,
    no: `Not ${t}`, more: `${t} is part of it. Type the whole name`, nan: 'Type a number', sent: 'Sent. You can still change it', safe: `<span>${esc(n.text ?? '')}. You’re safe!</span>`, blocked: `<span>You took ${esc(n.text ?? '')} from them</span>`,
  }[n.k];
  return `<p class="note ${['yes', 'safe', 'blocked'].includes(n.k) ? 'yes' : ''}" data-k="n${n.n}">${say}</p>`;
}
const chip = (h, k) => `<span class="tag ${h.t === mine() ? 'mine' : ''}" data-k="${esc(k ?? h.a)}" style="--c:${COLOUR[h.t]}"><span>${esc(h.a)}</span>${h.p ? `<b>${h.p}</b>` : ''}</span>`;
const chips = (hits, cls = '') => `<div class="chips ${cls}">${[...hits].reverse().map((h) => chip(h)).join('')}</div>`;
const missed = (a) => (a.length ? `<p><b>Nobody said</b></p><div class="chips still">${a.map((m) => `<span class="tag plain"><span>${esc(m.a ?? m)}</span>${m.p ? `<b>${m.p}</b>` : ''}</span>`).join('')}</div>` : '');
/** Teams and what they made this round, best first. */
const made = (pts, word = '') => {
  const t = [...view.teams].map((x) => ({ c: x.c, n: pts[x.c] ?? 0 })).sort((a, b) => b.n - a.n), top = t[0]?.n;
  return `<ul class="rows ${t.length > 6 ? 'many two' : ''}">${t.map((x) => `<li data-k="m${x.c}" class="${x.n && x.n === top ? 'win' : ''}">${tag(x.c)}<b>${x.n ? `+${x.n}` : word || '0'}</b></li>`).join('')}</ul>`;
};
const fight = (label, options) => `<div class="ask"><p>${label}</p>${options.map((x) => btn(`“${esc(x)}” should count`, 'claim', { k: `f${x}`, text: x })).join('')}</div>`;
const asked = () => { const c = view.q.claims.filter((x) => !x.done); return c.length ? `<p class="lead"><b>Going to a vote:</b> ${c.map((x) => `“${esc(x.text)}”`).join(', ')}</p>` : ''; };

const play = {
  list() {
    const q = view.q;
    return `${clock()}<p class="q">${esc(q.q)}</p>
      <div class="left">${q.left.some((x) => x[1]) ? `<i>Answers left</i>${q.left.map(([p, n]) => `<span class="${n ? '' : 'none'}"><b>${n}</b> at ${p}</span>`).join('')}` : '<span class="gone">The famous ones are gone. Others still count!</span>'}</div>
      ${chips(q.hits)}${note()}`;
  },
  emoji() {
    const q = view.q, i = q.got.findIndex((g) => g.t === mine());
    return `${clock()}<p class="row"><span><b>${esc(q.k)}</b></span><span>${q.i + 1} of ${q.count}</span></p><p class="emoji">${q.e}</p>${q.hint ? `<p class="hint">${esc(q.hint)}</p>` : ''}
      <div class="chips still">${q.got.map((g, j) => tag(g.t, `<b>${view.solo ? '' : `${ord(j + 1)} `}+${g.pts}</b>`, g.t === mine() ? 'mine' : '')).join('')}</div>${i >= 0 ? `<p class="note yes"><span>${view.solo ? `Yes! +${q.got[i].pts}` : `You were ${ord(i + 1)}! +${q.got[i].pts}`}</span></p>` : note()}`;
  },
  brain() {
    const q = view.q, us = T(mine())?.who ?? [];
    return `${clock()}<p class="row"><span><b>${view.mode === 'each' || us.length < 2 ? 'Match everyone' : 'Match your partner'}. No talking!</b></span><span>${q.i + 1} of ${q.count}</span></p><p class="q">${esc(q.q)}</p>
      ${q.mine ? `<p class="lead">You said <b>${esc(q.mine)}</b></p>` : ''}<p>${view.mode === 'each' ? '' : us.filter((w) => w.id !== view.me?.id).map((w) => `${esc(w.name)} ${q.done.includes(w.id) ? 'has answered.' : 'is thinking…'}`).join(' ')}</p>${note()}`;
  },
  near() {
    const q = view.q;
    return `${clock()}<p class="row"><span><b>${view.solo ? 'How close can you get?' : 'Closest wins'}</b></span><span>${q.i + 1} of ${q.count}</span></p><p class="q">${esc(q.q)}</p>
      ${q.mine ? `<p class="lead">${view.solo ? 'You' : (person(q.mine.by))} said <b>${num3(q.mine.v)}</b></p>` : ''}${view.solo ? '' : `<p>${q.done.length} of ${view.teams.length} have answered.</p>`}${note()}`;
  },
  last() {
    const q = view.q, inside = q.in.includes(mine());
    return `${clock()}<p class="q">${esc(q.q)}</p>
      ${view.solo ? `<p class="lead"><b>${q.hits.length}</b> so far</p>` : `<div class="stand">${view.teams.map((t) => tag(t.c, q.safe.includes(t.c) ? '<b>safe</b>' : '', q.in.includes(t.c) ? (q.safe.includes(t.c) ? 'in' : '') : 'out')).join('')}</div>`}
      ${!inside && view.me ? `<p>${q.blocked ? 'Wait for the next go.' : '<b>You’re out.</b> Now use up their answers: type one before they do.'}</p>` : ''}${chips(q.hits)}${note()}`;
  },
};
play.grab = play.final = play.list;

const show = {
  list() {
    const q = view.q;
    return `${clock()}<h2>${view.solo ? `+${q.pts[mine()] ?? 0}` : 'Time!'}</h2>${view.solo ? chips(q.hits, 'still') : made(q.pts)}
      ${q.can && q.off.length ? fight('Not on our list. Was one of these right? Everyone else votes. One try per round.', q.off.slice(-3)) : ''}${asked()}${missed(q.missed)}
      ${view.solo ? `<div class="foot">${btn('Next', 'skip')}</div>` : ''}`;
  },
  emoji() {
    const q = view.q;
    return `${clock()}<p class="emoji">${q.e}</p><p class="ans">${esc(q.a)}</p>${view.solo ? '' : `<div class="chips still">${q.got.map((g, j) => tag(g.t, `<b>${ord(j + 1)} +${g.pts}</b>`, g.t === mine() ? 'mine' : '')).join('') || '<p class="lead">Nobody got it.</p>'}</div>`}`;
  },
  brain() {
    const q = view.q, res = [...q.res].sort((a, b) => (b.t === mine()) - (a.t === mine()) || b.pts - a.pts), us = q.res.find((r) => r.t === mine());
    return `${clock()}<p class="q">${esc(q.q)}</p><ul class="rows ${res.length > 2 ? 'many' : ''}">${res.map((r) => `<li data-k="b${r.t}" class="said ${r.pts ? 'win' : ''}">${tag(r.t)}<span class="words">${r.words.length ? r.words.map((w) => esc(w.text)).join(` <em>${r.pts ? '=' : '≠'}</em> `) : 'nothing'}</span><b>${r.pts ? `+${r.pts}` : '0'}</b></li>`).join('')}</ul>
      ${q.can && us && !us.pts && us.words.length > 1 ? `<div class="ask"><p>Not fair? One vote per round.</p>${btn('It’s the same thing!', 'claim')}</div>` : ''}${asked()}`;
  },
  near() {
    const q = view.q, u = q.u === 'year' ? (n) => String(n) : num3, rows = [...q.res.map((r) => ({ ...r })), { v: q.a, true: 1 }].sort((a, b) => a.v - b.v || (a.true ?? 0) - (b.true ?? 0));
    return `${clock()}<p class="q">${esc(q.q)}</p><ul class="rows ${rows.length > 6 ? 'many' : ''}">${rows.map((r) => (r.true ? `<li class="true" data-k="true"><span>${esc(u(r.v))}${q.u && q.u !== 'year' ? ` ${esc(q.u)}` : ''}</span></li>` : `<li data-k="v${r.t}" class="${r.pts ? 'win' : ''}">${tag(r.t)}<span class="words">${esc(u(r.v))}${r.exact ? ' <b>exact!</b>' : ''}</span><b>${r.pts ? `+${r.pts}` : ''}</b></li>`)).join('')}</ul>${q.note ? `<p>${esc(q.note)}</p>` : ''}`;
  },
  last() {
    const q = view.q, out = q.fell ?? [];
    if (view.solo) return `${clock()}<h2>${q.over ? `You lasted ${q.hits.length}` : 'Safe!'}</h2>${q.over ? missed(q.missed) : chips(q.hits, 'still')}`;
    return `${clock()}<h1>${q.dead ? 'Nobody had one!' : out.length ? 'Out!' : 'Everyone’s safe'}</h1>${out.length && !q.dead ? `<div class="chips still">${out.map((c) => tag(c, '', c === mine() ? 'mine' : '')).join('')}</div>` : ''}
      ${q.over && !q.claims.some((c) => !c.done) ? `<p class="lead"><b>Still standing:</b></p><div class="chips still">${q.in.map((c) => tag(c, '<b>+100</b>', c === mine() ? 'mine' : '')).join('')}</div>` : `<p class="lead">${q.claims.some((c) => !c.done) ? 'The vote decides if they stay in.' : `${q.in.length} still in. Less time now.`}</p>`}
      ${q.can && q.off.length ? fight('Not on our list. Were you right? Everyone else votes. One try per round.', q.off.slice(-2)) : ''}${asked()}${q.over ? missed(q.missed) : ''}`;
  },
};
show.grab = show.final = show.list;

function vote() {
  const q = view.q, k = view.kind, now_ = q.claims.map((c, i) => ({ ...c, n: i })).filter((c) => c.i === q.i);
  const about = (c) => (k === 'brain' ? `${tag(c.t)} say these are the same: <b>${esc(c.text)}</b>${q.told ? '' : ` (+${c.pts})`}` : `${tag(c.t)} typed <b>“${esc(c.text)}”</b>. ${q.told ? '' : k === 'last' ? 'If it’s right, they stay in.' : `Is it right? (+${c.pts})`}`);
  const dots = (c, ok) => c.v.filter((x) => x.ok === ok).map((x) => `<i style="--c:${COLOUR[x.t]}"></i>`).join('');
  const press = (c, ok) => btn(ok ? 'It counts' : 'No way', 'vote', { k: `${ok ? 'y' : 'n'}${c.n}`, i: c.n, ok: ok ? 1 : '', cls: `big soft${c.mine === ok ? ' on' : ''}` }).replace('class="', `aria-pressed="${c.mine === ok}" class="`);
  return `${clock()}<h1>${!q.told ? 'Does it count?' : now_.length > 1 ? 'The verdict' : now_[0]?.ok ? 'It counts!' : 'No way!'}</h1><p class="q">${esc(q.q ?? '')}</p>${now_.map((c) => `<div class="ask ${q.told ? (c.ok ? 'good' : 'bad') : ''}" data-k="c${c.n}"><p>${about(c)}</p>${q.told ? `<p class="stamp">${c.ok ? (k === 'last' ? 'Still in!' : `+${c.pts}`) : 'Rejected'}</p>` : c.t === mine() || !view.me ? '<p><b>Convince them!</b></p>' : `<div class="two">${press(c, true)}${press(c, false)}</div>`}<div class="votes"><span>Yes</span>${dots(c, true)}<span>No</span>${dots(c, false)}</div></div>`).join('')}${q.told ? '' : '<p>If it’s a draw, it counts.</p>'}`;
}
function rob() {
  const { by, tie } = view.q.rob;
  if (by !== mine()) return `${clock()}<div class="mid"><div>${tag(by, '', 'big-tag')}</div><h1>${tie ? 'gets to choose' : 'won the round'}</h1><p class="lead">${tie ? 'It was a draw, so the team with fewer points chooses. ' : ''}They’re taking 100 points from one team. <b>Don’t let it be you!</b></p></div>`;
  return `${clock()}<h1>Cut someone off</h1><p class="lead">${tie ? 'It was a draw and you have fewer points, so you choose.' : 'You won the round.'} Take 100 points from:</p><ul class="seats ${view.teams.length > 5 ? '' : 'wide'}">${[...view.teams].filter((t) => t.c !== by).sort((a, b) => b.p - a.p).map((t) => `<li data-k="r${t.c}">${btn(`<span>${names(t.c)}</span><b>${t.p}</b>`, 'rob', { cls: 'pick', k: `r${t.c}`, c: t.c, off: !t.p }).replace('class="', `style="--c:${COLOUR[t.c]}" class="`)}</li>`).join('')}</ul>`;
}
const robbed = () => { const { by, from, n } = view.q.rob; return `${clock()}<div class="mid"><div>${tag(by, '', 'big-tag')}</div><p class="lead">took</p><p class="took">${n}</p><p class="lead">from</p><div>${tag(from, '', 'big-tag')}</div></div>`; };

function road(final) {
  const t = [...view.teams].sort((a, b) => b.p - a.p), max = Math.max(400, ...t.map((x) => Math.max(x.p, x.was))) * 1.04, go = ui.moved === view.r || final;
  return `<div class="road ${t.length > 8 ? 'nine' : t.length > 5 ? 'six' : t.length < 5 ? 'four' : ''}">${t.map((x) => `<div class="lane" data-k="l${x.c}"><p><span>${names(x.c)}</span><b>${!final && x.p !== x.was ? `<i>${x.p > x.was ? '+' : '−'}${Math.abs(x.p - x.was)}</i> ` : ''}${num3(go ? x.p : x.was)}</b></p><div class="car" style="--x:${((go ? x.p : x.was) / max).toFixed(4)}">${car(x.c)}</div></div>`).join('')}</div>`;
}
function score() {
  const t = [...view.teams].sort((a, b) => b.p - a.p), i = t.findIndex((x) => x.c === mine()), next = view.r + 2 === view.of;
  return `<div class="row"><h2>Road 90</h2>${menu()}</div>${road()}
    <p class="lead">${i < 0 ? '' : i === 0 ? (t[1]?.p === t[0].p ? 'It’s a draw for 1st place.' : `You’re in front by ${t[0].p - t[1].p}.`) : `You’re ${ord(i + 1)}, ${t[i - 1].p - t[i].p} behind ${names(t[i - 1].c)}.`}</p>
    <div class="foot">${next ? '<p class="center"><b>The final is next. Everything is worth double.</b></p>' : ''}${view.me?.boss ? btn(next ? 'Start the final' : 'Next round', 'next') : `<p class="lead center">${esc(view.host)} starts the next round.</p>`}</div>`;
}
const AWARD = {
  fast: (a) => `<b>Fastest thumbs:</b> ${(person(a.id))}, ${a.n} right answers`,
  rare: (a) => `<b>Best find:</b> ${(person(a.id))} with “${esc(a.text)}”`,
  thief: (a) => `<b>Worst driver:</b> ${names(a.t)}, took ${a.n} from others`,
  victim: (a) => `<b>Most cut off:</b> ${names(a.t)}, lost ${a.n}`,
  same: (a) => `<b>Same brain:</b> ${names(a.t)}, matched ${a.n} time${a.n > 1 ? 's' : ''}`,
  wrong: (a) => `<b>Most confident:</b> ${(person(a.id))}, ${a.n} wrong answers`,
};
function end() {
  const t = [...view.teams].sort((a, b) => b.p - a.p), win = t.filter((x) => x.p === t[0].p);
  if (view.solo) return aloneEnd(t[0].p);
  return `<div class="row"><p class="lead">${win.length > 1 ? 'A draw!' : win[0].who.length > 1 ? 'The winners' : 'The winner'}</p>${menu()}</div>${win.map((x) => `<div>${tag(x.c, '', 'big-tag')}</div>`).join('')}${road(true)}
    <ul class="rows awards">${view.q.awards.map((a) => `<li>${AWARD[a.k](a)}</li>`).join('')}</ul>
    <div class="foot">${view.me?.boss ? `${btn('Play again', 'start')}${btn('Change the teams', 'lobby', { cls: 'big soft' })}` : `<p class="lead center">${esc(view.host)} can start another game.</p>`}</div>`;
}
function aloneEnd(p) {
  const s = ui.solo ?? {}, beat = s.dare ? p - s.dare.score : 0;
  return `<div class="mid"><h1>${num3(p)}</h1><p class="lead">${s.dare ? (beat > 0 ? `You beat ${esc(s.dare.name)} by ${beat}!` : beat === 0 ? `Exactly the same as ${esc(s.dare.name)}.` : `${esc(s.dare.name)} got ${num3(s.dare.score)}. So close.`.replace(' So close.', beat > -150 ? ' So close.' : '')) : s.record ? 'Your best so far!' : `Your best is ${num3(load('best', 0))}.`}</p>
    <ul class="rows awards">${view.q.awards.map((a) => `<li>${AWARD[a.k](a)}</li>`).join('')}</ul></div>
    <div class="foot">${btn('Send it to a friend', 'challenge')}${btn('Play again', 'random', { cls: 'big soft' })}${btn('Home', 'home', { cls: 'link' })}</div>`;
}
const sheet = () => {
  const running = view?.ends > 0;
  return `<div class="sheet" data-act="shut" data-k="sheet"><div>${btn(snd.isMuted() ? 'Turn sound on' : 'Turn sound off', 'mute')}${view?.me?.boss && running ? btn(view.paused ? 'Continue' : 'Pause', 'pause') : ''}${view?.me?.boss && !view.solo && !['lobby', 'end'].includes(view.phase) ? btn('Stop and change teams', 'lobby', { cls: 'big soft' }) : ''}${btn('Leave the game', 'leave', { cls: 'big soft' })}${btn('Close', 'shut', { cls: 'link' })}</div></div>`;
};

/* ---------- drawing ---------- */
function render() {
  let html;
  const p = view?.phase;
  if (!view) html = before[ui.at]();
  else if (!view.me && p !== undefined) html = before.wait();
  else if (p === 'lobby') html = lobby();
  else if (p === 'intro') html = intro();
  else if (p === 'play') html = play[view.kind]();
  else if (p === 'show') html = show[view.kind]();
  else html = { vote, rob, robbed, score, end }[p]();
  app.className = view ? p : ui.at;
  morph(app, html + (ui.sheet ? sheet() : ''));
  root.style.setProperty('--bg', view?.me ? COLOUR[view.me.c] : '#49b3f0');
  document.querySelector('meta[name=theme-color]').content = view?.me ? COLOUR[view.me.c] : '#49b3f0';
  document.body.classList.toggle('paused', !!view?.paused);
  typing();
}
/** The box you type in lives outside the redrawn part, so the keyboard stays up between questions. */
function typing() {
  const p = view?.phase, k = view?.kind, on = !!view?.me && !ui.sheet, more = (p === 'show' || p === 'vote') && (k === 'last' || (['emoji', 'brain', 'near'].includes(k) && view.q.i + 1 < view.q.count));
  const open = on && p === 'play', ghost = on && !open && ((p === 'intro' && (view.q.set || ui.set === view.r)) || more);
  const box = k === 'near' ? num : text, other = box === num ? text : num;
  const had = document.activeElement === other;
  bar.hidden = !open && !ghost;
  bar.classList.toggle('ghost', ghost);
  box.hidden = false;
  if (had) box.focus({ preventScroll: true });
  other.hidden = true;
  if (bar.hidden && (document.activeElement === text || document.activeElement === num)) document.activeElement.blur();
  if (open) box.placeholder = view.paused ? 'The clock is stopped' : k === 'near' ? 'Your number' : k === 'last' && view.q.safe.includes(mine()) ? 'You’re safe' : k === 'emoji' && view.q.got.some((g) => g.t === mine()) ? 'You got it!' : 'Type here';
  document.body.classList.toggle('typing', open);
}
let lastSec = -1;
function beatClock() {
  if (!view?.ends) return;
  const l = left(), s = Math.ceil(l / 1000);
  root.style.setProperty('--t', Math.min(1, l / view.len).toFixed(4));
  if (s === lastSec) return;
  lastSec = s;
  for (const e of document.querySelectorAll('[data-secs]')) e.textContent = s;
  const hot = view.phase === 'play' && s <= 5;
  document.body.classList.toggle('hot', hot);
  if (view.paused) return;
  if (hot && s > 0) sfx.tick();
  if (view.phase === 'intro' && s <= 3 && s > 0) sfx.count();
}
setInterval(beatClock, 100);

/* ---------- what changed, and what it sounds like ---------- */
function news(old, v) {
  const turned = !old || old.phase !== v.phase || old.r !== v.r || old.q?.i !== v.q?.i;
  const n = v.me?.note, was = old?.me?.note;
  if (n && (n.n !== was?.n || n.k !== was?.k)) {
    if (n.k === 'yes' || n.k === 'safe' || n.k === 'blocked') { sfx.hit(n.pts ? [10, 25, 50, 75, 100].filter((x) => x <= n.pts).length * 2 : 4); snd.buzz(30); }
    if (n.k === 'more') sfx.late();
    if (n.k === 'taken' || n.k === 'have') { sfx.late(); snd.buzz([20, 40, 20]); shake(); }
    if (n.k === 'off' || n.k === 'no' || n.k === 'nan') { sfx.no(); shake(); }
  }
  if (v.phase === 'vote' && v.q.told && !old?.q?.told) { const won = v.q.claims.some((c) => c.i === v.q.i && c.ok); if (won) sfx.hit(7); else sfx.boom(); snd.buzz(won ? 60 : [120, 60, 120]); }
  if (!turned) return;
  lastSec = -1;
  text.value = num.value = '';
  if (v.phase === 'play') { sfx.horn(); snd.buzz(80); }
  if (v.phase === 'show') { sfx.bell(); snd.buzz([60, 60, 60]); }
  if (v.phase === 'robbed') { sfx.horn(); if (v.q.rob.from === v.me?.c) snd.buzz([200, 80, 200]); }
  if (v.phase === 'score') { sfx.go(); setTimeout(() => { if (view?.phase === 'score') { ui.moved = view.r; render(); } }, 500); }
  if (v.phase === 'end') sfx.win();
  // One phone drums for the whole table.
  if (v.phase === 'play' && (v.me?.name === v.host || v.solo)) snd.startBeat(Math.max(0, v.ends - now()), v.len); else snd.stopBeat();
  app.scrollTop = 0;
  if (v.seen) save('seen', v.seen);
  if (v.phase === 'end' && v.solo) finished(v);
}
function shake() { bar.classList.remove('shake'); void bar.offsetWidth; bar.classList.add('shake'); }
let toastId = 0;
function tell(t, stay) { toast.textContent = t; toast.classList.add('on'); clearTimeout(toastId); if (!stay) toastId = setTimeout(() => toast.classList.remove('on'), 2600); }

const forget = () => { ui.kept = null; save('in', null); };
const on = {
  view(v, at, code, fresh) {
    offset = at - Date.now();
    // On a new line the name may never have arrived, and a new server may count from lower.
    if (fresh) ui.asked = false;
    if (ui.lost) toast.classList.remove('on');
    if (view && !fresh && v.r === view.r && v.phase === view.phase && v.n < view.n) return;
    const old = view;
    if (code) { ui.room = code; if (query.get('g') !== code) { query.set('g', code); history.replaceState(null, '', `/?g=${code}`); } }
    ui.lost = false; ui.busy = false;
    view = v;
    if (!v.me) { if (!ui.asked) { ui.asked = true; conn.send({ t: 'join', name: ui.name }); } } else ui.asked = false;
    if (v.me && code && (ui.kept?.room !== code || Date.now() - ui.kept.at > 60e3)) save('in', ui.kept = { room: code, at: Date.now() });
    if (v.phase === 'lobby' || v.phase === 'end') ui.set = -1;
    news(old, v);
    render();
    if (v.me?.note && v.me.note.n !== old?.me?.note?.n) $('said').textContent = app.querySelector('.note')?.textContent ?? '';
    awake();
  },
  error(e) { ui.busy = false; tell(e); if (view && !view.me) { quit('name'); } },
  lost() { if (!ui.lost && view) { ui.lost = true; tell('Reconnecting…', true); } },
  gone(why, again) { forget(); quit('gone'); ui.why = why; ui.again = again; render(); },
};
async function awake() { if (wake || document.visibilityState !== 'visible') return; try { wake = await navigator.wakeLock?.request('screen'); wake?.addEventListener('release', () => { wake = null; }); } catch { /* not allowed */ } }
function quit(to) { conn?.stop(); conn = null; view = null; ui.asked = false; ui.sheet = ''; ui.busy = false; ui.moved = -1; snd.stopBeat(); if (to !== 'name') { ui.code = to === 'gone' ? ui.code : ''; history.replaceState(null, '', '/'); query.delete('g'); } ui.at = to; render(); }

/* ---------- alone ---------- */
async function alone(o) {
  conn?.stop(); view = null; ui.moved = -1;
  ui.solo = o; ui.at = 'wait'; render();
  conn = await local({ key, name: ui.name || 'You', seed: o.daily, picks: o.dare?.picks, seen: o.daily || o.dare ? undefined : load('seen', undefined), on });
  if (!conn) quit('home');
}
function finished(v) {
  const p = v.teams[0].p, s = ui.solo;
  s.record = p > load('best', 0); s.picks = v.q.picks; s.score = p;
  if (s.record) save('best', p);
  if (s.daily) save('daily', { day: s.daily, score: p });
}
async function share(data) {
  try { if (navigator.share) { await navigator.share(data); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${data.text} ${data.url}`); tell('Link copied'); } catch { prompt('Copy this link', data.url); }
}

/* ---------- taps and typing ---------- */
const acts = {
  home() { quit('home'); },
  host() { ui.code = ''; ui.at = 'name'; render(); focus('name'); },
  join() { ui.at = 'code'; render(); focus('code'); },
  code() { ui.code = $('code').value.toUpperCase().replace(/[^A-Z]/g, ''); if (ui.code.length !== 4) return tell('The code has four letters'); ui.at = 'name'; render(); focus('name'); },
  enter() {
    ui.name = $('name').value.replace(/\s+/g, ' ').trim();
    if (!ui.name) { tell('Type your name first'); return focus('name'); }
    save('name', ui.name);
    $('name').blur();
    ui.busy = true; ui.asked = false; render();
    conn = connect({ code: ui.code, create: !ui.code, key, on });
  },
  again() { ui.code = ui.room; ui.at = 'name'; ui.busy = true; render(); conn = connect({ code: ui.room, create: false, key, on }); },
  alone() { ui.at = 'alone'; render(); },
  daily() { alone({ daily: today() }); },
  random() { alone({}); },
  accept() { alone({ dare }); },
  challenge() { const s = ui.solo; share({ title: 'El7a2!', text: `I got ${s.score} in El7a2! Can you beat me?`, url: `${location.origin}/?c=${s.picks.map((x) => x.toString(36)).join('.')}&s=${s.score}${ui.name ? `&n=${encodeURIComponent(ui.name)}` : ''}` }); },
  share() { share({ title: 'El7a2!', text: `Join my El7a2! game. The code is ${ui.room}.`, url: `${location.origin}/?g=${ui.room}` }); },
  qr() { ui.qr = !ui.qr; render(); },
  menu() { ui.sheet = 'menu'; render(); },
  shut() { ui.sheet = ''; render(); if (view?.phase === 'play') (num.hidden ? text : num).focus({ preventScroll: true }); },
  mute() { snd.setMuted(!snd.isMuted()); ui.sheet = ''; render(); },
  pause() { conn.send({ t: 'pause' }); ui.sheet = ''; render(); if (!view.paused) snd.stopBeat(); },
  leave() { conn?.send({ t: 'leave' }); forget(); quit('home'); },
  sit(d) { conn.send({ t: 'sit', c: Number(d.c) }); },
  mode() { conn.send({ t: 'mode', mode: view.mode === 'pairs' ? 'each' : 'pairs' }); },
  mix() { conn.send({ t: 'mix' }); },
  start() { ui.moved = -1; conn.send({ t: 'start', seen: load('seen', undefined) }); },
  lobby() { ui.sheet = ''; conn.send({ t: 'lobby' }); },
  // This tap also opens the keyboard: phones only allow that from a tap.
  ready() { bar.hidden = false; bar.classList.add('ghost'); const b = view.kind === 'near' ? num : text; b.hidden = false; (b === num ? text : num).hidden = true; b.focus({ preventScroll: true }); ui.set = view.r; conn.send({ t: 'ready' }); },
  claim(d) { conn.send({ t: 'claim', text: d.text }); },
  vote(d) { conn.send({ t: 'vote', i: Number(d.i), ok: !!d.ok }); },
  kick(d) { conn.send({ t: 'kick', id: Number(d.id) }); },
  rob(d) { conn.send({ t: 'rob', c: Number(d.c) }); },
  next() { conn.send({ t: 'next' }); },
  skip() { conn.send({ t: 'skip' }); },
};
function focus(id) { const e = $(id); e?.focus({ preventScroll: true }); e?.select?.(); }
document.addEventListener('click', (e) => {
  snd.unlock();
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled || (b.classList.contains('sheet') && e.target !== b)) return;
  sfx.tap();
  acts[b.dataset.act]?.(b.dataset);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target.id === 'name' || e.target.id === 'code')) { e.preventDefault(); snd.unlock(); acts[e.target.id === 'name' ? 'enter' : 'code'](); } if (e.key === 'Escape' && ui.sheet) acts.shut(); });
bar.addEventListener('submit', (e) => {
  e.preventDefault();
  const box = num.hidden ? text : num, t = box.value.trim();
  if (!t || view?.phase !== 'play') return;
  if (view.paused) return tell('The clock is stopped');
  if (conn.send({ t: 'say', text: t, at: `${view.r}.${view.q.i}` })) box.value = '';
  box.focus({ preventScroll: true });
});
// Pressing Send must not close the keyboard.
bar.querySelector('button').addEventListener('pointerdown', (e) => e.preventDefault());
// Neither must a tap on the page while somebody is typing. Taps on buttons still work.
app.addEventListener('pointerdown', (e) => { if (document.activeElement === text || document.activeElement === num) e.preventDefault(); });

/* The keyboard covers half the phone, so the page is only as tall as what is left. */
const vv = window.visualViewport;
function fit() {
  const h = vv?.height ?? innerHeight;
  root.style.setProperty('--h', `${h}px`);
  root.style.setProperty('--top', `${vv?.offsetTop ?? 0}px`);
  document.body.classList.toggle('tight', h < 560);
}
vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); addEventListener('resize', fit);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && view) awake(); });
fit();
render();
// Somebody who refreshed, or whose phone closed the page, goes straight back into their game.
{ const was = load('in', null); if (ui.at === 'name' && ui.name && was?.room === ui.code && Date.now() - was.at < 15 * 60e3) { ui.room = ui.code; acts.again(); } }
