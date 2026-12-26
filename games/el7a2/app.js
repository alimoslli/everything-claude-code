import './old.js';
import * as rear from './back.js';
import { NAMES, host, ride } from './cast.js';
import { esc, morph } from './dom.js';
import * as fx from './fx.js';
import { connect, local } from './net.js';
import qrcode from './qrcode.mjs';
import { SAY } from './sayings.js';
import * as snd from './sound.js';
import { VOICE } from './voice.js';

/** The same as in engine.js, which the first page does not wait for. */
const ROB = 200;
const $ = (id) => document.getElementById(id);
const app = $('app'), bar = $('bar'), text = $('text'), toast = $('toast'), root = document.documentElement;
const sfx = new Proxy(snd.sfx, { get: (o, k) => o[k] ?? (() => {}) });

/* ---------- names and colours ---------- */
const COLOUR = ['#49b3f0', '#ff9a2e', '#7fd058', '#ff6b5b', '#ffd02b', '#b79bff', '#72d3cb', '#ff9ccb', '#e9dcc3', '#b9c1c8', '#6f9cf5', '#d98a4b', '#b7c64a', '#f0788f', '#f7bd7a', '#a58be8', '#4db89c', '#dc9af0', '#cfa970', '#93a9c0'];
/** Twenty rides from ten vehicles: the second ten are the same vehicles in other colours. */
const ride_ = (c) => (c < 10 ? c : (c + 5) % 10);
/** What a round is called, what to do in one sentence, and what that looks like. */
const eg = (q, a) => `<div class="eg"><p>${q}</p><div class="chips still">${a.map(([x, c, b]) => `<span class="tag" style="--c:${COLOUR[c]}"><span>${x}</span>${b ? `<b>${b}</b>` : ''}</span>`).join('')}</div></div>`;
const ROUND = {
  grab: { name: 'El7a2!', say: '<b>Type as many answers as you can.</b> The first person to type one keeps it.', solo: '<b>Type as many answers as you can.</b> Any answer that makes sense is fine.', eg: eg('Name a fruit', [['Mango', 3, ''], ['Battikh', 1, ''], ['Kiwi', 0, '']]) },
  vs: { name: 'This or that', say: '<b>Tap the right one.</b> Faster is more points.', eg: '' },
  brain: { name: 'Same brain', say: '<b>Type what you think everyone else is typing.</b> No talking!', team: '<b>Type the same thing as your partner.</b> No talking!', eg: eg('A pizza topping', [['Cheese', 0, ''], ['Cheese', 3, ''], ['Olives', 1, '']]) },
  final: { name: 'The final', say: '<b>Type as many answers as you can.</b> This time everything is worth double.', eg: '' },
};
const ORD = ['1st', '2nd', '3rd'];
const ord = (n) => ORD[n - 1] ?? `${n}th`;

/* ---------- what this phone remembers ---------- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(`el7a2:${k}`)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(`el7a2:${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
/** Every question this phone has had, oldest first, so that it never gets one twice. A new name when they are renumbered. */
const SEEN = 'seen5', BEST = 'best5';
let seen = load(SEEN, {});
function remember([k, i]) {
  if (seen[k]?.at(-1) === i) return;
  // Another tab, or a game before this one, may have added some.
  seen = { ...load(SEEN, seen) }; seen[k] = [...(seen[k] ?? []).filter((x) => x !== i), i].slice(-1500);
  save(SEEN, seen);
}
let key = load('key', '');
if (!/^[a-z0-9]{24}$/.test(key)) { key = Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => (n % 36).toString(36)).join(''); save('key', key); }

const query = new URLSearchParams(location.search);
/** ?v=5&c=game&s=score&n=name: somebody's solo game to beat. The number changes when the questions are renumbered. */
const LINK = '5';
const dare = (() => {
  const c = query.get('c'), s = Number(query.get('s'));
  if (!c || query.get('v') !== LINK || !/^[0-9a-z]{1,3}(\.[0-9a-z]{1,3}){12}$/.test(c) || !(s >= 0 && s < 1e5)) return null;
  return { tape: c, score: s, name: (query.get('n') ?? '').slice(0, 12) || 'Your friend' };
})();
const ui = { at: dare ? 'dare' : 'home', name: load('name', ''), code: (query.get('g') ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4), sheet: '', qr: false, moved: -1, solo: null, lost: false, busy: false, garage: false, run: 0, street: Array.from({ length: 10 }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, 5) };
if (ui.code.length === 4 && !dare) ui.at = 'name';
if (query.get('c') && !dare) { ui.stale = true; ui.at = 'alone'; }

let view = null, conn = null, offset = 0, wake = null;
const now = () => Date.now() + offset;

/* ---------- small pieces ---------- */
const btn = (label, act, { cls = 'big', off = false, k = act, ...data } = {}) => `<button type="button" class="${cls}" data-k="${esc(k)}" data-act="${act}"${Object.entries(data).map(([a, b]) => ` data-${a}="${esc(b)}"`).join('')}${off ? ' disabled' : ''}>${label}</button>`;
const T = (c) => view.teams.find((t) => t.c === c);
const names = (c) => { const t = T(c); return t ? t.who.map((w) => `<bdi${w.on ? '' : ' class="off"'}>${esc(w.name)}</bdi>`).join(' &amp; ') || 'Nobody' : 'Nobody'; };
const tag = (c, extra = '', cls = '') => `<span class="tag ${cls}" style="--c:${COLOUR[c]}"><span>${names(c)}</span>${extra}</span>`;
const person = (id) => `<bdi>${esc(view.teams.flatMap((t) => t.who).find((w) => w.id === id)?.name ?? '')}</bdi>`;
const num3 = (n) => Number(n).toLocaleString('en-US');
const mine = () => view.me?.c;
const left = () => (view.paused ? view.paused : Math.max(0, view.ends - now()));
const car = (c, mood) => ride(ride_(c), mood, COLOUR[c]);
/** What is painted on the back of somebody's car: what they earned last game, or what such a car always says. */
const said = ([k, i]) => { const a = SAY[k]; return a[i % a.length]; };
const saying = (c) => { const t = T(c), own = SAY.cars[ride_(c)], road = view.road; return t?.line ? said(t.line) : own[(road + (c > 9 ? 1 : 0)) % own.length]; };
/** The back of a car. It is drawn once it is on the page. */
const back = (c, { line = saying(c), old = null, small = '', cls = '', move = '' } = {}) => { const t = T(c), x = JSON.stringify({ c: ride_(c), colour: COLOUR[c], ar: line[0], line: line[2], old: old?.[0] ?? '', big: t.who.map((w) => w.name).join(' & '), small, people: t.who.length, move }); return `<canvas class="back ${cls}" role="img" aria-label="${esc(`${line[1]}: ${line[2]}`)}" data-back="${esc(x)}" data-keep="${esc(x)}"></canvas>`; };
/** What the man with the whistle says. Everybody in a room reads the same line, and it is a different one every round and every game. */
const fill = (t, x) => esc(t).replace(/\{(\w+)\}/g, (_, k) => x[k] ?? '');
const line_ = (k, i = 0) => { const a = VOICE[k]; if (!a?.length) return null; const step = [5, 7, 11].find((n) => a.length % n) ?? 1; return a[((view?.road ?? 0) * step + (view?.r ?? 0) + i + 99) % a.length]; };
const voice = (k, { pose = 'call', i = 0, x = {}, cls = '' } = {}) => { const l = line_(k, i); return l ? `<div class="voice ${cls}" data-k="v-${k}">${host(pose)}<p><b>${fill(l[0], x)}</b>${l[1] ? `<small>${fill(l[1], x)}</small>` : ''}</p></div>` : ''; };
const num_ = (n, { from = n, sign = '', ms = 500, k = '' } = {}) => `<b data-n="${n}" data-from="${from}" data-ms="${ms}"${sign ? ` data-sign="${sign}"` : ''}${k ? ` data-k="${k}"` : ''} data-keep="${n}">${sign && n > 0 ? sign : ''}${num3(n)}</b>`;
const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="4" r="2.6"/><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="20" r="2.6"/></svg>';
const menu = () => `<button type="button" class="dots" data-act="menu" aria-label="Menu">${DOTS}</button>`;
const clock = () => `<div class="top"><span class="secs" data-secs>${Math.ceil(left() / 1000)}</span><div class="time"><i></i><span class="rider">${view.me ? car(mine()) : ''}</span>${view.phase === 'play' && view.q.fast ? '<span class="quick" data-quick></span>' : ''}</div>${view.phase === 'play' ? `<span class="pts" id="pts">${num_(view.q.pts?.[mine()] ?? 0, { sign: '+', k: `p${view.r}` })}</span>` : ''}${menu()}</div>`;
const plate = (a) => `<div class="plate"><small><span>SHAM</span><span>MASR</span></small><strong>${a}</strong></div>`;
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
      <h1 class="plate logo" aria-label="El7a2!"><small aria-hidden="true"><span>SHAM</span><span>MASR</span></small><strong aria-hidden="true">El<i>7</i>a<i>2</i>!</strong></h1>
      <p class="lead">Everyone on their own phone. Type the answers before your friends do.</p></div>
    <div class="road" aria-hidden="true">${ui.street.map((c, i) => `<button type="button" tabindex="-1" data-act="beep" data-c="${c}" style="--i:${i};animation-delay:${-[0, 2.6, 4.9, 1.4, 5.2][i]}s;animation-duration:${[7, 7, 7, 5.6, 5.6][i]}s">${car(c)}</button>`).join('')}</div>
    <div class="foot">${btn('Start a game', 'host')}<div class="two">${btn('I have a code', 'join', { cls: 'big soft' })}${btn('Play alone', 'alone', { cls: 'big soft' })}</div></div>`,
  name: () => `<div class="mid"><h1>Your name?</h1>
      <input id="name" data-k="name" class="field" data-keep="n" value="${esc(ui.name)}" maxlength="12" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="Your name">
      ${ui.code ? `<p class="lead">Then you’re in, even if they already started.</p>` : ''}</div>
    <div class="foot">${btn(ui.busy ? 'One second…' : ui.code ? 'Join the game' : 'Next', 'enter', { off: ui.busy })}${btn('Back', 'home', { cls: 'link' })}</div>`,
  code: () => `<div class="mid"><h1>Game code?</h1>
      <input id="code" data-k="code" class="field" data-keep="c" value="${esc(ui.code)}" maxlength="4" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" aria-label="The four letters">
      <p class="lead">Four letters. Ask a friend who’s in the game.</p></div>
    <div class="foot">${btn('Next', 'code')}${btn('Back', 'home', { cls: 'link' })}</div>`,
  alone: () => {
    const best = load(BEST, 0);
    return `<div class="mid"><h1>Play alone</h1><p class="lead">Five short rounds, about 4 minutes. Then send your score to a friend.</p>${ui.stale ? '<p class="lead">That challenge was from the old questions. Start a new one!</p>' : ''}${best ? `<p class="lead">Your best is <b>${num3(best)}</b>.</p>` : ''}${voice('solo', { i: ui.street[0] })}</div>
    <div class="foot">${btn('Play', 'random')}${btn('Back', 'home', { cls: 'link' })}</div>`;
  },
  dare: () => `<div class="mid"><h1>${esc(dare.name)} got ${num3(dare.score)}</h1><p class="lead">Can you beat that? You get the same questions. It takes about 4 minutes.</p></div>
    <div class="foot">${btn(`Beat ${esc(dare.name)}`, 'accept')}${btn('Not now', 'home', { cls: 'link' })}</div>`,
  gone: () => `<div class="mid"><h1>Oops</h1><p class="lead">${esc(ui.why)}</p></div><div class="foot">${ui.again ? btn('Back to the game', 'again') : ''}${btn('Home', 'home', { cls: 'big soft' })}</div>`,
  wait: () => '<div class="mid"><h1>One second…</h1></div>',
};

/* ---------- the room before it starts ---------- */
function lobby() {
  const me = view.me, all = view.teams.flatMap((t) => t.who), n = all.length, pairs = view.mode === 'pairs';
  const empty = COLOUR.map((_, c) => c).filter((c) => !T(c) && (!pairs || c < 10)), free = pairs ? empty[0] : undefined, ready = view.teams.length > 1;
  const last = [...all].sort((a, b) => b.id - a.id)[0];
  return `<div class="row"><h2>${n < 2 ? 'Invite your friends' : `${n} players`}</h2>${menu()}</div>
    ${ui.qr ? qr(ui.room) : `<div class="plate code"><small><span>GAME CODE</span></small><strong>${[...ui.room].map((x) => `<span>${x}</span>`).join('')}</strong></div>`}
    <div class="two">${btn('Send the link', 'share', { cls: n < 2 ? 'big' : 'big soft' })}${btn(ui.qr ? 'Show the code' : 'Show a QR code', 'qr', { cls: 'big soft' })}</div>
    ${n > 1 && n < 9 && !pairs ? voice('join', { i: n, x: { name: esc(last.name) } }) : ''}
    ${pairs ? '<p>Teams of two. <b>Tap a team to move to it.</b></p>' : ''}
    ${ui.garage && !pairs && me ? `<div class="garage"><p><b>Pick your car</b></p><div>${empty.map((c) => btn(car(c, 'sleep'), 'sit', { cls: 'spare', k: `e${c}`, c, 'aria-label': 0 }).replace(' data-aria-label="0"', ` aria-label="${NAMES[ride_(c)]}"`)).join('')}</div></div>` : ''}
    <ul class="seats bays">${view.teams.map((t) => { const us = t.c === me?.c; return `<li data-k="t${t.c}">${btn(`<span class="car${us ? ' live' : ''}" data-c="${t.c}">${car(t.c, t.who.some((w) => w.on) ? '' : 'sleep')}</span><span>${names(t.c)}<small>${pairs && t.who.length === 1 ? 'needs a partner' : us ? 'you' : ''}</small></span>`, us ? 'honk' : 'sit', { cls: `pick seat${us ? ' on' : ''}`, k: `s${t.c}`, c: t.c, off: !pairs && !us }).replace('class="', `style="--c:${COLOUR[t.c]}" class="`)}</li>`; }).join('')}
      ${free !== undefined && me && T(me.c)?.who.length > 1 ? `<li data-k="free">${btn(`<span class="car">${car(free, 'sleep')}</span><span>New team</span>`, 'sit', { cls: 'pick seat free', k: 'sf', c: free }).replace('class="', `style="--c:${COLOUR[free]}" class="`)}</li>` : ''}</ul>
    ${me?.boss ? all.filter((w) => !w.on).map((w) => btn(`${esc(w.name)} isn’t here. Remove them`, 'kick', { cls: 'link', k: `x${w.id}`, id: w.id })).join('') : ''}
    <div class="foot">${pairs ? btn('Mix the teams', 'mix', { cls: 'big soft', off: n < 3 }) : ''}
      <p class="center">${ready ? 'Friends can still join after you start.' : pairs && n > 1 ? 'You need at least two teams.' : 'You need at least two players.'}</p>
      ${btn('Start', 'start', { off: !ready || !me })}</div>`;
}

/* ---------- the rounds ---------- */
function intro() {
  const k = view.kind, R = ROUND[k], pairs = view.mode === 'pairs' && !view.solo;
  const say = (view.solo && R.solo) || (pairs && T(mine())?.who.length > 1 && R.team) || R.say;
  return `${clock()}<div class="mid"><p class="lead">Round ${view.r + 1} of ${view.of}</p>${plate(R.name)}<p class="lead say">${say}</p>${R.eg}${k === 'final' && !view.solo ? voice('final') : ''}</div>
    ${view.solo ? `<div class="foot">${btn('Go', 'skip')}</div>` : ''}
    <div class="lights" aria-hidden="true"><div><i></i><i></i><i></i></div></div>`;
}
function note() {
  const n = view.me?.note;
  if (!n) return `<p class="note tip">${view.phase === 'play' && view.kind !== 'brain' && view.kind !== 'vs' ? 'Not sure it counts? Type it anyway.' : ''}</p>`;
  const t = n.text ? `“${esc(n.text)}”` : '', by = n.t !== undefined && n.t !== mine() ? tag(n.t) : '';
  const say = {
    yes: `<span>${esc(n.text ?? '')} <b>+${n.pts}</b></span>${ui.run > 2 ? `<span class="run">${ui.run} in a row!</span>` : `<small>${view.kind === 'final' ? 'double ' : ''}${n.base}${n.fast ? ` + ${n.fast} fast` : ''} + ${n.long} long</small>`}`,
    extra: `<span>${esc(n.text ?? '')} <b>+${n.pts}</b></span><small>${view.solo ? 'I trust you' : 'Your friends decide after'}</small>`,
    taken: `${esc(n.text ?? '')}: too late ${by}`, have: `You already have ${esc(n.text ?? '')}`,
    short: 'Type a bit more', full: `I don’t know ${t}, and you’ve used your ${n.max} wild answers`, sent: 'Sent. You can still change it',
  }[n.k];
  return `<p class="note ${['yes', 'extra'].includes(n.k) ? 'yes' : ''}" data-k="n${n.n}">${say}</p>`;
}
const chip = (h, k) => `<span class="tag ${h.t === mine() ? 'mine' : ''}${h.out ? ' thrown' : ''}" data-k="${esc(k ?? h.a)}" style="--c:${COLOUR[h.t]}"><span>${esc(h.a)}</span>${h.p && !h.out ? `<b>${h.p}</b>` : ''}</span>`;
const chips = (hits, cls = '') => `<div class="chips ${cls}">${[...hits].reverse().map((h) => chip(h)).join('')}</div>`;
const missed = (a) => (a.length ? `<p><b>${view.solo ? 'You missed' : 'Nobody said'}</b></p><div class="chips still">${a.map((m, i) => `<span class="tag plain" style="--i:${i}"><span>${esc(m.a)}</span><b>${m.p}</b></span>`).join('')}</div>` : '');
/** What everybody came up with, in their own words: the best part to read out loud. Everybody gets some of theirs in. */
const said_ = (all) => {
  const most = view.teams.length > 14 ? 9 : 14;
  const by = new Map(); for (const h of all) if (!h.out) by.set(h.t, [...(by.get(h.t) ?? []), h]);
  const out = []; for (let i = 0; out.length < most && [...by.values()].some((l) => l[i]); i++) for (const l of by.values()) if (l[i] && out.length < most) out.push(l[i]);
  return out.length ? `<p><b>You said</b></p><div class="chips still">${out.map((h, i) => `<span class="tag" data-k="y${i}" style="--i:${i};--c:${COLOUR[h.t]}"><span>${esc(h.a)}</span></span>`).join('')}</div>` : '';
};
/** Teams and what they made this round, best first. */
const made = (pts) => {
  const t = [...view.teams].map((x) => ({ c: x.c, n: pts[x.c] ?? 0 })).sort((a, b) => b.n - a.n), top = t[0]?.n;
  return `<ul class="rows ${t.length > 6 ? 'many two' : ''}">${t.map((x) => `<li data-k="m${x.c}" class="${x.n && x.n === top ? 'win' : ''}"><span class="car">${car(x.c, x.n && x.n === top ? 'happy' : x.n ? '' : 'sad')}</span>${tag(x.c)}${x.n ? num_(x.n, { from: 0, sign: '+', ms: 700 }) : '<b>0</b>'}</li>`).join('')}</ul>`;
};
const count = (q, t) => `<p class="row"><span><b>${t}</b></span><span>${q.i + 1} of ${q.count}</span></p>`;
const BAS = () => `<div class="bas" aria-hidden="true">${host('stop')}<b>BAS.</b></div>`;

const play = {
  list() {
    const q = view.q, all = [...q.hits, ...q.extra];
    return `${clock()}<p class="q">${esc(q.q)}</p>${chips(all)}${note()}`;
  },
  brain() {
    const q = view.q, us = T(mine())?.who ?? [], here = view.teams.flatMap((t) => t.who).filter((w) => w.on);
    return `${clock()}${count(q, us.length < 2 ? 'Match everyone. No talking!' : 'Match your partner. No talking!')}<p class="q">${esc(q.q)}</p>
      ${q.mine ? `<p class="lead">You said <b>${esc(q.mine)}</b></p>` : ''}<p>${us.length < 2 ? `${here.filter((w) => q.done.includes(w.id)).length} of ${here.length} have answered` : us.filter((w) => w.id !== view.me?.id).map((w) => `${esc(w.name)} ${q.done.includes(w.id) ? 'has answered.' : 'is thinking…'}`).join(' ')}</p>${note()}`;
  },
  vs() {
    const q = view.q;
    return `${clock()}${count(q, 'Tap the right one')}<p class="q">${esc(q.q)}</p>${sides(q)}<p class="note">${q.mine === null ? '' : view.solo || q.by === view.me?.id ? 'Locked in.' : `${person(q.by)} tapped for your team.`}</p>`;
  },
};
const sides = (q, done) => `<div class="vs" data-k="vs${view.r}.${q.i}">${q.two.map((x, i) => `${btn(`<span>${esc(x)}</span>${done ? `<span class="bets">${q.res.filter((b) => b.v === i).map((b) => `<span class="car">${car(b.t, b.ok ? 'happy' : 'sad')}</span>`).join('')}</span>` : ''}`, 'side', { cls: `side s${i}${q.mine === i ? ' on' : ''}${done ? (q.right === i ? ' right' : ' wrong') : ''}`, k: `s${i}`, i, off: done || q.mine !== null || !view.me })}`).join('<i class="or">or</i>')}</div>`;
play.grab = play.final = play.list;

/** The answers the game does not know. They count, unless most of the others say no. */
function check() {
  const q = view.q, some = q.extra.some((x) => x.mine), open_ = q.extra.some((x) => x.t !== mine());
  return `${clock()}${BAS()}<h2>Do these count?</h2><p><b>Tap No on the bad ones.</b> If most of you say no, it’s out.</p>
    <ul class="rows judge">${q.extra.map((x, i) => `<li data-k="x${i}" class="${x.out ? 'gone' : ''}"><span class="words">${esc(x.a)}</span>${tag(x.t)}${x.t === mine() || !view.me ? `<b>${x.no ? `${x.no} no` : 'yours'}</b>` : btn(x.no ? `No <i>${x.no}</i>` : 'No', 'no', { cls: `no${x.mine ? ' on' : ''}`, k: `no${i}`, i, on: x.mine ? '' : 1 }).replace('class="', `aria-pressed="${!!x.mine}" class="`)}</li>`).join('')}</ul>
    <div class="foot">${view.me && !q.fine ? btn(!open_ ? 'OK' : some ? 'Done' : 'All good', 'fine') : `<p class="lead center">${q.done} of ${q.on} are done</p>`}</div>`;
}
const show = {
  list() {
    const q = view.q, own = [...q.hits, ...q.extra].filter((x) => x.t === mine());
    return `${clock()}${view.solo || !q.extra.length ? BAS() : ''}<p class="q small">${esc(q.q)}</p>${view.solo ? `<h2>+${q.pts[mine()] ?? 0}</h2>${chips(own, 'still')}` : made(q.pts)}
      ${!view.solo && !q.missed.length ? said_([...q.hits, ...q.extra]) : missed(q.missed)}${view.solo ? `<div class="foot">${btn('Next', 'skip')}</div>` : ''}`;
  },
  brain() {
    const q = view.q, res = [...q.res].sort((a, b) => (b.t === mine()) - (a.t === mine()) || b.pts - a.pts);
    return `${clock()}${count(q, 'Who matched?')}<p class="q">${esc(q.q)}</p><ul class="rows ${res.length > 2 ? 'many' : ''}">${res.map((r) => `<li data-k="b${r.t}" class="said ${r.pts ? 'win' : ''}">${tag(r.t)}<span class="words">${r.words.length ? r.words.map((w) => esc(w.text)).join(` <em>${r.pts ? '=' : '≠'}</em> `) : 'nothing'}</span><b>${r.pts ? `+${r.pts}` : '0'}</b></li>`).join('')}</ul>`;
  },
  vs() {
    const q = view.q, us = q.res.find((x) => x.t === mine());
    return `${clock()}${count(q, us?.ok ? `Yes! +${us.pts}` : us ? 'Nope!' : view.me ? 'Too slow!' : '')}<p class="q">${esc(q.q)}</p>${sides(q, true)}<p class="lead fact">${esc(q.note)}</p>`;
  },
};
show.grab = show.final = show.list;

function rob() {
  const { by, tie } = view.q.rob;
  if (by !== mine()) return `${clock()}<div class="mid"><div class="solo-car rev">${car(by, 'angry')}</div><div>${tag(by, '', 'big-tag')}</div><h1>won the round</h1><p class="lead">They’re taking ${ROB} points from somebody. <b>Don’t let it be you!</b></p></div>`;
  return `${clock()}<h1>You won!</h1><p class="lead">${tie ? 'It was a draw, and you have fewer points. ' : ''}<b>Take ${ROB} points from:</b></p><ul class="seats ${view.teams.length > 5 ? '' : 'wide'}">${[...view.teams].filter((t) => t.c !== by).sort((a, b) => b.p - a.p).map((t) => `<li data-k="r${t.c}">${btn(`<span class="car">${car(t.c, t.p ? 'scared' : 'sleep')}</span><span>${names(t.c)}</span><b>${t.p}</b>`, 'rob', { cls: 'pick row1', k: `r${t.c}`, c: t.c, off: !t.p }).replace('class="', `style="--c:${COLOUR[t.c]}" class="`)}</li>`).join('')}</ul>`;
}
/** Their car's own saying one time, and something every car says when it leaves with your points the next. */
const leaving = (c) => (T(c).line || view.r % 2 === 0 ? saying(c) : said(['took', view.road + view.r]));
/** Whoever loses the points looks at the back of the car that has them. */
function robbed() {
  const { by, from, n } = view.q.rob;
  if (from === mine()) return `<div class="behind"><p class="lead"><b>${names(by)} took ${n} from you</b></p>${back(by, { line: leaving(by), small: `+${n}`, cls: 'gone' })}</div>`;
  return `${clock()}<div class="mid"><div class="road duel"><span class="car a" id="thief">${car(by, 'happy')}</span><span class="car b" id="victim">${car(from, 'sad')}</span></div><div>${tag(by, '', 'big-tag')}</div><p class="lead">took</p><p class="took">${num_(n, { from: 0, ms: 900, k: 'took' })}</p><p class="lead">from</p><div>${tag(from, '', 'big-tag')}</div></div>`;
}

function road(final) {
  const t = [...view.teams].sort((a, b) => b.p - a.p), max = Math.max(400, ...t.map((x) => Math.max(x.p, x.was))) * 1.04, go = ui.moved === view.r || final;
  const mood = (x, i) => (final ? (x.p === t[0].p ? 'happy' : i === t.length - 1 ? 'sad' : '') : x.p > x.was ? 'happy' : x.p < x.was ? 'sad' : '');
  return `<div class="road ${ui.driving ? 'driving' : ''} ${t.length > 12 ? 'crowd' : t.length > 8 ? 'nine' : t.length > 5 ? 'six' : t.length < 5 ? 'four' : ''}">${t.map((x, i) => `<div class="lane" data-k="l${x.c}"><p><span>${names(x.c)}</span><b>${!final && x.p !== x.was ? `<i>${x.p > x.was ? '+' : '−'}${Math.abs(x.p - x.was)}</i> ` : ''}${num_(go ? x.p : x.was, { ms: 1700, k: `n${x.c}` })}</b></p><div class="car${x.c === mine() ? ' me' : ''}" data-c="${x.c}"${x.c === mine() ? ' data-act="honk"' : ''} style="--x:${((go ? x.p : x.was) / max).toFixed(4)}">${car(x.c, go ? mood(x, i) : '')}</div></div>`).join('')}</div>`;
}
function score() {
  const t = [...view.teams].sort((a, b) => b.p - a.p), us = t.find((x) => x.c === mine()), up = us && t.filter((x) => x.p > us.p), ahead = up?.at(-1), tied = us && t.filter((x) => x.p === us.p).length > 1;
  return `<div class="row"><h2>After round ${view.r + 1}</h2>${menu()}</div>${road()}
    <p class="lead">${!us ? '' : !ahead ? (tied ? 'It’s a draw for 1st place.' : `You’re in front by ${us.p - (t[1]?.p ?? 0)}.`) : `You’re ${ord(up.length + 1)}, ${ahead.p - us.p} behind ${names(ahead.c)}.`}</p>
    <div class="foot"><p class="lead center">Next: <b>${ROUND[view.next].name}</b> in <b data-secs>${Math.ceil(left() / 1000)}</b></p></div>`;
}
/** Why somebody got this saying on the back. */
const WHY = {
  win: () => 'Won the game', lose: () => 'Came last', took: (x) => `Took ${x} from the others`, robbed: (x) => `Lost ${x} to the others`, rare: (x) => `Found “${x}”`, match: (x) => `Matched ${x} times`, vote: (x) => (x > 1 ? `${x} answers we didn’t have` : 'An answer we didn’t have'), wrong: (x) => `${x} wrong answers`, slow: (x) => `Too late ${x} times`, comeback: (x) => `Came back from ${ord(x)}`, any: () => '',
};
const painted = (c, o = {}) => { const p = view.q.paint.find((x) => x.c === c), t = T(c); return `<figure data-k="b${c}">${back(c, { old: p.had ? said(p.had) : SAY.cars[ride_(c)][view.road % SAY.cars[ride_(c)].length], small: num3(t.p), ...o })}${WHY[p.k](p.x) && !view.solo ? `<figcaption>${esc(WHY[p.k](p.x))}</figcaption>` : ''}</figure>`; };
function end() {
  const t = [...view.teams].sort((a, b) => b.p - a.p), win = t.filter((x) => x.p === t[0].p), us = T(mine());
  if (view.solo) return aloneEnd(t[0].p);
  return `<div class="row"><p class="lead">${win.length > 1 ? 'A draw!' : win[0].who.length > 1 ? 'The winners' : 'The winner'}</p>${menu()}</div>${win.map((x) => `<div class="champ"><span class="car dance">${car(x.c, 'happy')}</span>${tag(x.c, '', 'big-tag')}</div>`).join('')}${win.some((x) => x.c === mine()) || !view.me ? voice('win', { pose: 'bow', x: { team: names(win[0].c) } }) : voice('lose', { pose: 'shrug', x: { team: names(win[0].c) } })}
    ${us ? `${painted(us.c, { move: 'paint' })}${btn('Send this to the group', 'picture', { cls: 'big soft' })}` : ''}${road(true)}
    <div class="backs">${t.filter((x) => x.c !== us?.c).map((x) => painted(x.c)).join('')}</div>
    <div class="foot">${view.ends ? `<div class="two">${btn('Stop here', 'wait', { cls: 'big soft' })}${btn(`Next game <span data-secs>${Math.ceil(left() / 1000)}</span>`, 'start')}</div>` : `${btn('Play again', 'start', { off: view.teams.length < 2 })}`}</div>`;
}
function aloneEnd(p) {
  const s = ui.solo ?? {}, beat = s.dare ? p - s.dare.score : 0;
  return `<div class="mid"><h1>${num_(p, { from: 0, ms: 1400, k: 'total' })}</h1><p class="lead">${s.dare ? (beat > 0 ? `You beat ${esc(s.dare.name)} by ${beat}!` : beat === 0 ? `Exactly the same as ${esc(s.dare.name)}.` : `${esc(s.dare.name)} got ${num3(s.dare.score)}.${beat > -150 ? ' So close.' : ''}`) : s.record ? 'Your best so far!' : `Your best is ${num3(load(BEST, 0))}.`}</p>${painted(mine(), { move: 'paint' })}</div>
    <div class="foot">${btn('Challenge a friend', 'challenge')}<div class="two">${btn('Play again', 'random', { cls: 'big soft' })}${btn('Send the picture', 'picture', { cls: 'big soft' })}</div>${btn('Home', 'home', { cls: 'link' })}</div>`;
}
const sheet = () => {
  const p = view?.phase, room = view && !view.solo, boss = view?.me?.boss, soft = { cls: 'big soft' };
  return `<div class="sheet" data-act="shut" data-k="sheet"><div>${p === 'lobby' && view.me ? `${boss ? btn(view.mode === 'pairs' ? 'Everyone for themselves' : 'Play in teams of two', 'mode', { ...soft, off: view.mode !== 'pairs' && view.teams.length < 4 }) : ''}${view.mode === 'pairs' ? '' : btn('Change my car', 'garage', soft)}` : ''}${room && p !== 'lobby' ? btn('Invite somebody', 'share', soft) : ''}${btn(snd.isMuted() ? 'Turn sound on' : 'Turn sound off', 'mute', soft)}${boss && view.ends > 0 && p !== 'end' ? btn(view.paused ? 'Continue' : 'Pause', 'pause', soft) : ''}${room && (p === 'end' || (boss && p !== 'lobby')) ? btn('Go to the waiting room', 'lobby', soft) : ''}${btn('Screen looks broken? Fix it', 'fix', soft)}${btn('Leave the game', 'leave', soft)}${btn('Close', 'shut', { cls: 'link' })}</div></div>`;
};

/* ---------- drawing ---------- */
/** If a screen cannot be drawn on top of the last one, draw it from nothing. If even that fails, load the page again: it goes back into the game by itself. */
function render() {
  try { draw(); return; } catch (e) { report('draw', e); }
  try { app.textContent = ''; draw(); } catch (e) { report('draw again', e); fresh_(); }
}
function draw() {
  let html;
  const p = view?.phase;
  if (!view) html = before[ui.at]();
  else if (!view.me) html = before.wait();
  else if (p === 'play') html = play[view.kind]();
  else if (p === 'show') html = show[view.kind]();
  else html = { lobby, intro, check, rob, robbed, score, end }[p]();
  app.className = view ? p : ui.at;
  morph(app, html + (ui.sheet ? sheet() : ''));
  backs();
  fx.run(app, p === 'score' || p === 'robbed' || p === 'end' ? (i) => sfx.coin(i) : null);
  root.style.setProperty('--bg', view?.me ? COLOUR[view.me.c] : '#49b3f0');
  document.querySelector('meta[name=theme-color]').content = view?.me ? COLOUR[view.me.c] : '#49b3f0';
  document.body.classList.toggle('paused', !!view?.paused);
  typing();
}
/** What went wrong on this phone, for the server's log: the error and the kind of phone. Never a name or a code. */
let told = 0;
function report(what, e) {
  console.error(what, e);
  if (told++ > 4) return;
  try { navigator.sendBeacon?.('/api/ws', `${what}: ${e?.message ?? e} | ${String(e?.stack ?? '').replace(/\?[^\s:)]*/g, '').slice(0, 400)} | ${view?.phase ?? ui.at} ${view?.kind ?? ''} | ${innerWidth}x${innerHeight}@${devicePixelRatio} | ${navigator.userAgent}`.slice(0, 1000)); } catch { /* never mind */ }
}
/** Load the page again, but never round and round. */
function fresh_() { try { if (Date.now() - Number(sessionStorage.getItem('fresh') ?? 0) < 20e3) return; sessionStorage.setItem('fresh', Date.now()); } catch { return; } location.reload(); }
addEventListener('error', (e) => { if (e.error) report('error', e.error); });
addEventListener('unhandledrejection', (e) => report('promise', e.reason));
/** Draws every back that is new on the page, and moves the ones that move. */
const drawn = new WeakMap();
/** Only what is on the screen holds a picture: twenty big ones at once are too much for some phones. */
const near = 'IntersectionObserver' in window ? new IntersectionObserver((a) => { for (const x of a) { const e = x.target; if (x.isIntersecting) drawBack(e); else if (drawn.has(e) && JSON.parse(e.dataset.back).move !== 'paint') { drawn.delete(e); e.width = e.height = 1; } } }, { root: null, rootMargin: '250px' }) : null;
const seenBy = new WeakSet();
function backs() {
  for (const e of app.querySelectorAll('canvas[data-back]')) {
    if (!near) drawBack(e); else if (!seenBy.has(e)) { seenBy.add(e); near.observe(e); } else if (drawn.has(e)) drawBack(e);
  }
}
function drawBack(e) {
  if (drawn.get(e) === e.dataset.back) return;
  const mark = e.dataset.back, x = JSON.parse(mark), put = (o) => { if (e.isConnected && drawn.get(e) === mark) rear.show(e, { ...x, ...o }); };
  drawn.set(e, mark);
  const go = () => { if (x.move !== 'paint' || fx.still()) return put({ t: 1 }); put({ t: 0 }); brush(e, put); };
  if (document.fonts.check('64px Lalezar', 'اA')) go(); else rear.fonts().then(go);
}
/** The old line is crossed out and the new one is painted, once it is on the screen. */
function brush(e, put) {
  const see = new IntersectionObserver((a) => {
    if (!a.some((x) => x.isIntersecting)) return;
    see.disconnect();
    const t0 = performance.now(); let noise = 0;
    const step = (now_) => {
      if (!e.isConnected) return;
      const t = now_ - t0 - 700;
      if (t > 0 && noise === 0) { noise = 1; sfx.brush(); }
      if (t < 480) put({ t: 0, wiped: Math.max(0, t / 480) }); else if (t < 760) put({ t: 0, old: '' }); else { if (noise === 1) { noise = 2; sfx.paint?.(); } put({ t: Math.min(1, (t - 760) / 1700), old: '' }); }
      if (t < 2460) requestAnimationFrame(step); else fx.burst(e, { k: 'star', n: 9, up: 220, colours: ['#fff6dc', '#ffd02b'] });
    };
    requestAnimationFrame(step);
  }, { threshold: 0.55 });
  see.observe(e);
}
/** The box you type in lives outside the redrawn part, so the keyboard stays up between questions. It is there before the round starts, so that people can open the keyboard in time. */
function typing() {
  const p = view?.phase, k = view?.kind, on = !!view?.me && !ui.sheet && k !== 'vs';
  const open = on && p === 'play', early = on && (p === 'intro' || (p === 'show' && k === 'brain' && view.q.i + 1 < view.q.count));
  bar.hidden = !open && !early;
  bar.classList.toggle('early', early);
  if (bar.hidden && document.activeElement === text) text.blur();
  text.placeholder = view?.paused ? 'The clock is stopped' : p === 'intro' ? 'Tap here to get ready' : early ? 'Next one…' : k === 'brain' ? 'What will they say?' : 'Type here';
  document.body.classList.toggle('typing', open || early);
}
let lastSec = -1;
function beatClock() {
  if (!view?.ends) return;
  const l = left(), s = Math.ceil(l / 1000);
  root.style.setProperty('--t', Math.min(1, l / view.len).toFixed(4));
  if (view.phase === 'play' && view.q.fast) { const e = document.querySelector('[data-quick]'), n = Math.ceil(view.q.fast * Math.min(1, l / view.len)) * (view.kind === 'final' ? 2 : 1); if (e) { e.textContent = `+${n}`; e.classList.toggle('back', l / view.len < 0.45); } }
  if (s === lastSec) return;
  lastSec = s;
  if (view.paused) document.body.dataset.light = '';
  for (const e of document.querySelectorAll('[data-secs]')) e.textContent = s;
  const hot = s <= 5 && (['play', 'rob'].includes(view.phase));
  document.body.classList.toggle('hot', hot);
  if (view.paused) return;
  if (hot && s > 0) sfx.tick();
  // Red, amber, green.
  document.body.dataset.light = view.phase === 'intro' && s <= 3 && s > 0 ? s : '';
  if (view.phase === 'intro' && s <= 3 && s > 0) { sfx.count(); snd.buzz(25); }
}
setInterval(beatClock, 100);

/* ---------- what changed: how it sounds, and then how it looks ---------- */
let later = [];
/** Only if the game is still on the same screen by then. */
const soon = (ms, f) => { const p = view?.phase, r = view?.r, i = view?.q?.i; later.push(setTimeout(() => { if (view?.phase === p && view.r === r && view.q?.i === i) f(); }, ms)); };
/** How special an answer was, 0 to 4: that decides how loud the party is. */
const tier = (n) => Math.max(0, [10, 25, 50, 75, 100].filter((x) => x <= n).length - 1);
const worth = (n) => tier(n.base ?? n.pts);
function news(old, v) {
  const turned = !old || old.phase !== v.phase || old.r !== v.r || old.q?.i !== v.q?.i;
  const n = v.me?.note, was = old?.me?.note, c = v.me?.c;
  if (v.q?.id) remember(v.q.id);
  // The drums stop with the clock, and come back with it.
  if (!turned && !!old.paused !== !!v.paused) { lastSec = -1; if (v.paused) snd.stopBeat(); else if (v.phase === 'play' && (v.me?.name === v.host || v.solo)) snd.startBeat(Math.max(0, v.ends - now()), v.len); }
  if (turned) { later.forEach(clearTimeout); later = []; ui.driving = false; if (v.phase === 'intro') ui.run = 0; }
  if (n && (n.n !== was?.n || n.k !== was?.k)) {
    if (n.k === 'yes') { sfx.hit(worth(n), ui.run); ui.run += 1; snd.buzz(30); }
    if (n.k === 'extra') { sfx.hit(1, ui.run); ui.run += 1; snd.buzz(30); }
    if (n.k === 'taken' || n.k === 'have') { sfx.late(); snd.buzz([20, 40, 20]); shake(); }
    if (n.k === 'short' || n.k === 'full') { ui.run = 0; sfx.no(); shake(); }
  }
  if (!turned) return;
  lastSec = -1;
  document.body.dataset.light = '';
  text.value = '';
  if (v.phase === 'intro') { sfx.slam(); ui.garage = false; }
  if (v.phase === 'play') { if (v.q.i) sfx.whoosh(); else sfx.start(); snd.buzz(80); }
  if (v.phase === 'show') { heard(v, c); snd.buzz([60, 60, 60]); }
  if (v.phase === 'check') { sfx.whistle(); snd.buzz([60, 60, 60]); }
  if (v.phase === 'rob') sfx.whoosh();
  if (v.phase === 'robbed') { sfx.steal(); if (v.q.rob.from === c) { snd.buzz([200, 80, 200]); setTimeout(() => sfx.horn(ride_(v.q.rob.by)), 350); } }
  if (v.phase === 'end') { ui.moved = v.r; sfx.win(); }
  // One phone drums for the whole table.
  if (v.phase === 'play' && !v.paused && (v.me?.name === v.host || v.solo)) snd.startBeat(Math.max(0, v.ends - now()), v.len); else snd.stopBeat();
  app.scrollTop = 0;
  if (v.phase === 'end' && v.solo) finished(v);
}
/** The answer is out. */
function heard(v, c) {
  const k = v.kind, q = v.q, us = q.res?.find((x) => x.t === c);
  if (k === 'vs') { if (us?.ok) { sfx.hit(us.pts > 80 ? 3 : 2, ui.run); ui.run += 1; } else { ui.run = 0; sfx.no(); } return; }
  if (k === 'brain') { if (us?.pts) sfx.yes(); else sfx.nope(); return; }
  if (v.solo || !q.extra.length) sfx.whistle(); else sfx.roll();
}
/** After the new screen is drawn: what moves on it. */
function scene(old, v) {
  const turned = !old || old.phase !== v.phase || old.r !== v.r || old.q?.i !== v.q?.i, n = v.me?.note, was = old?.me?.note, c = v.me?.c, el = (q) => app.querySelector(q), mineColour = COLOUR[c] ?? '#ffd02b';
  if (n && ['yes', 'extra'].includes(n.k) && n.n !== was?.n) {
    const t = n.k === 'extra' ? 1 : worth(n), pts = $('pts');
    fx.fly(`+${n.pts}`, bar, pts, `t${t}`).then(() => { fx.hop(pts, 1.4); fx.burst(pts, { n: 4 + t * 4, power: 0.5 + t * 0.12, colours: ['#fff', '#ffd02b', '#16181c'] }); });
    if (t > 2) fx.burst(bar, { n: 10 + t * 5, up: 260, wide: 120, colours: ['#fff', '#ffd02b'] });
    if (t === 4) { fx.flash('#ffd02b', 0.55); fx.burst(bar, { k: 'star', n: 9, up: 420, wide: 130, colours: ['#ffd02b', '#fff'] }); ui.rare = n.text ?? ''; }
    fx.hop(el('.rider svg'), 1);
  }
  // Somebody else in my team scored.
  else if (!turned && v.phase === 'play' && (v.q.pts?.[c] ?? 0) > (old.q?.pts?.[c] ?? 0)) fx.hop($('pts'), 1.2);
  // Honks, and people coming in.
  for (const t of v.teams) {
    const o = old?.teams.find((x) => x.c === t.c), e = () => el(`.car[data-c="${t.c}"] svg`);
    if (o && t.h > o.h && t.c !== c) { fx.hop(e(), 1.2); if (v.me?.boss) sfx.horn(ride_(t.c)); }
    if (old && v.phase === 'lobby' && old.phase === 'lobby' && t.who.length > (o?.who.length ?? 0) && !(t.c === c && !old.me)) { fx.hop(e(), 1.3); if (v.me?.boss) sfx.horn(ride_(t.c)); }
  }
  if (!turned) return;
  if (v.phase === 'intro') soon(230, () => { fx.jolt(app, 7); const p = fx.at(el('.plate')); if (p) for (const x of [p.x - p.w / 2, p.x + p.w / 2]) fx.burst({ x, y: p.y + p.h / 2 }, { k: 'smoke', n: 8, colours: ['#fff'], size: 2, power: 0.6 }); });
  // Said afterwards, so it never covers the clock while people type.
  if (v.phase === 'intro') ui.rare = '';
  if (v.phase === 'show' && ui.rare) { const answer = esc(ui.rare); ui.rare = ''; soon(1600, () => say_('rare', { answer })); }
  if (v.phase === 'show') {
    const us = v.q.res?.find((x) => x.t === c);
    if (v.kind === 'vs' && us?.ok) fx.burst(el('.side.right'), { n: 26, power: 1.2, colours: ['#fff', '#ffd02b', mineColour] });
    if (v.kind === 'vs' && us && !us.ok) fx.jolt(app, 6);
    if (v.kind === 'brain' && us?.pts) fx.burst(el('.said.win'), { k: 'paper', n: 50, up: 300, wide: 140, colours: [mineColour, '#fff', '#ffd02b'] });
    if (['grab', 'final'].includes(v.kind)) { soon(500, () => { if ((v.q.pts[c] ?? 0) && v.q.pts[c] === Math.max(...Object.values(v.q.pts))) fx.burst(el('.rows .win'), { k: 'paper', n: 46, up: 260, wide: 140, colours: [mineColour, '#fff', '#ffd02b'] }); }); }
  }
  if (v.phase === 'robbed' && v.q.rob.from === c) { soon(330, () => fx.jolt(app, 12)); soon(3300, () => fx.burst(el('.behind .back'), { k: 'smoke', n: 26, wide: 120, size: 2.4, colours: ['#3b3f46', '#7b828c', '#fff'] })); } else if (v.phase === 'robbed') { soon(560, () => { fx.jolt(app, 10); fx.burst($('victim'), { k: 'star', n: 7, up: 200 }); fx.pour($('victim'), $('thief'), 16, (i) => { sfx.coin(i); fx.hop(el('#thief svg'), 0.35); }); }); }
  if (v.phase === 'score') soon(500, () => { ui.moved = v.r; ui.driving = true; sfx.race(1900); render(); soon(1900, () => { ui.driving = false; render(); const top = el('.lane .car'); fx.burst(top, { n: 16, colours: ['#fff', '#ffd02b'] }); }); });
  if (v.phase === 'end') { const w = [...v.teams].sort((a, b) => b.p - a.p)[0]; fx.rain([COLOUR[w.c], '#fff', '#ffd02b', '#16181c'], v.solo ? 1.2 : 3.5); }
}
/** One line from the host over the game, for a moment. */
function say_(k, x) { const l = line_(k, ui.run); if (l) tell(fill(l[0], x).replace(/&#39;/g, '’').replace(/&amp;/g, '&')); }
function shake() { bar.classList.remove('shake'); void bar.offsetWidth; bar.classList.add('shake'); }
let toastId = 0;
function tell(t, stay) { toast.textContent = t; toast.classList.add('on'); clearTimeout(toastId); if (!stay) toastId = setTimeout(() => toast.classList.remove('on'), 2600); }

const forget = () => { ui.kept = null; save('in', null); };
const on = {
  view(v, at, code, fresh) {
    // The quickest message knows the time best. A slow one must not turn the clock back, or it ticks twice.
    const x = at - Date.now();
    offset = fresh || v.solo || x < offset - 3000 ? x : Math.max(offset, x);
    // On a new line the name may never have arrived, and a new server may count from lower.
    if (fresh) ui.asked = false;
    if (ui.lost) toast.classList.remove('on');
    if (view && !fresh && v.r === view.r && v.phase === view.phase && v.n < view.n) return;
    const old = view;
    if (code) { ui.room = code; if (query.get('g') !== code) { query.set('g', code); history.replaceState(null, '', `/?g=${code}`); } }
    ui.lost = false; ui.busy = false;
    view = v;
    if (!v.me) { if (!ui.asked) { ui.asked = true; conn.send({ t: 'join', name: ui.name, seen }); } } else ui.asked = false;
    if (v.me && code && (ui.kept?.room !== code || Date.now() - ui.kept.at > 60e3)) save('in', ui.kept = { room: code, at: Date.now() });
    news(old, v);
    render();
    try { scene(old, v); } catch (e) { report('scene', e); }
    if (v.me?.note && v.me.note.n !== old?.me?.note?.n) $('said').textContent = app.querySelector('.note')?.textContent ?? '';
    awake();
  },
  error(e) { ui.busy = false; tell(e); if (view && !view.me) { quit('name'); } },
  lost() { if (!ui.lost && view) { ui.lost = true; tell('Reconnecting…', true); } },
  gone(why, again) { if (again !== 'tab') forget(); // Both tabs share the saved game.
    quit('gone'); ui.why = why; ui.again = again; render(); },
};
async function awake() { if (wake || document.visibilityState !== 'visible') return; try { wake = await navigator.wakeLock?.request('screen'); wake?.addEventListener('release', () => { wake = null; }); } catch { /* not allowed */ } }
function quit(to) { conn?.stop(); conn = null; view = null; ui.asked = false; ui.sheet = ''; ui.busy = false; ui.garage = false; ui.moved = -1; ui.driving = false; snd.stopBeat(); if (to !== 'name') { ui.code = to === 'gone' ? ui.code : ''; history.replaceState(null, '', '/'); query.delete('g'); } ui.at = to; render(); }

/* ---------- alone ---------- */
async function alone(o) {
  conn?.stop(); view = null; ui.moved = -1;
  ui.solo = o; ui.at = 'wait'; render();
  conn = await local({ key, name: ui.name || 'You', tape: o.dare?.tape, seen, on });
  if (!conn) quit('home');
}
function finished(v) {
  const p = v.teams[0].p, s = ui.solo;
  s.record = p > load(BEST, 0); s.tape = v.q.tape; s.score = p;
  if (s.record) save(BEST, p);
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
  random() { alone({}); },
  accept() { alone({ dare }); },
  async picture() {
    const c = mine(), t = T(c), line = said(T(c).line);
    tell('One second…', true);
    const blob = await rear.picture({ c: ride_(c), colour: COLOUR[c], ar: line[0], line: line[2], big: t.who.map((w) => w.name).join(' & '), small: num3(t.p), people: t.who.length }, { place: 'El7a2!', date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }).catch(() => null);
    toast.classList.remove('on');
    if (!blob) return tell('That didn’t work. Take a screenshot!');
    const file = new File([blob], 'el7a2.png', { type: 'image/png' });
    try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'el7a2.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); tell('Picture saved');
  },
  challenge() { const s = ui.solo; share({ title: 'El7a2!', text: `I got ${s.score} in El7a2! Can you beat me?`, url: `${location.origin}/?v=${LINK}&c=${s.tape}&s=${s.score}${ui.name ? `&n=${encodeURIComponent(ui.name)}` : ''}` }); },
  share() { share({ title: 'El7a2!', text: `Join my El7a2! game. The code is ${ui.room}.`, url: `${location.origin}/?g=${ui.room}` }); },
  qr() { ui.qr = !ui.qr; render(); },
  menu() { ui.sheet = 'menu'; render(); },
  shut() { ui.sheet = ''; render(); if (view?.phase === 'play') if (!bar.hidden) text.focus({ preventScroll: true }); },
  fix() { try { sessionStorage.removeItem('fresh'); } catch { /* private mode */ } location.reload(); },
  garage() { ui.garage = !ui.garage; ui.sheet = ''; render(); app.querySelector('.garage')?.scrollIntoView({ block: 'center' }); },
  mute() { snd.setMuted(!snd.isMuted()); ui.sheet = ''; render(); },
  pause() { conn.send({ t: 'pause' }); ui.sheet = ''; render(); },
  leave() { conn?.send({ t: 'leave' }); forget(); quit('home'); },
  sit(d) { ui.garage = false; conn.send({ t: 'sit', c: Number(d.c) }); },
  mode() { ui.sheet = ''; ui.garage = false; conn.send({ t: 'mode', mode: view.mode === 'pairs' ? 'each' : 'pairs' }); },
  mix() { conn.send({ t: 'mix' }); },
  wait() { conn.send({ t: 'wait' }); },
  start() { ui.moved = -1; conn.send({ t: 'start', seen }); },
  lobby() { ui.sheet = ''; conn.send({ t: 'lobby' }); },
  side(d, b) { snd.buzz(30); fx.hop(b, 0.6); fx.burst(b, { n: 8, power: 0.6 }); conn.send({ t: 'say', text: String(d.i), at: `${view.r}.${view.q.i}` }); },
  honk(d, b) { const c = mine(); sfx.horn(ride_(c)); snd.buzz(40); fx.hop(b.querySelector('svg'), 1.2); if (view.phase !== 'play') conn.send({ t: 'honk' }); },
  beep(d, b) { sfx.horn(Number(d.c)); snd.buzz(40); fx.hop(b.querySelector('svg'), 1.5); fx.burst(b, { k: 'smoke', n: 6, colours: ['#fff'], size: 1.6, power: 0.4 }); },
  no(d) { conn.send({ t: 'no', i: Number(d.i), on: !!d.on }); },
  fine() { conn.send({ t: 'fine' }); },
  kick(d) { conn.send({ t: 'kick', id: Number(d.id) }); },
  rob(d) { conn.send({ t: 'rob', c: Number(d.c) }); },
  skip() { conn.send({ t: 'skip' }); },
};
function focus(id) { const e = $(id); e?.focus({ preventScroll: true }); e?.select?.(); }
document.addEventListener('click', (e) => {
  snd.unlock();
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled || (b.classList.contains('sheet') && e.target !== b)) return;
  if (!['honk', 'beep'].includes(b.dataset.act)) sfx.tap();
  acts[b.dataset.act]?.(b.dataset, b);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target.id === 'name' || e.target.id === 'code')) { e.preventDefault(); snd.unlock(); acts[e.target.id === 'name' ? 'enter' : 'code'](); } if (e.key === 'Escape') { if (ui.sheet) acts.shut(); } });
bar.addEventListener('submit', (e) => {
  e.preventDefault();
  const t = text.value.trim();
  if (!t || view?.phase !== 'play') return;
  if (view.paused) return tell('The clock is stopped');
  if (conn.send({ t: 'say', text: t, at: `${view.r}.${view.q.i}` })) text.value = '';
  text.focus({ preventScroll: true });
});
// Pressing Send must not close the keyboard.
bar.querySelector('button').addEventListener('pointerdown', (e) => e.preventDefault());
// Neither must a tap on the page while somebody is typing. Taps on buttons still work.
app.addEventListener('pointerdown', (e) => { if (document.activeElement === text) e.preventDefault(); });

/* The keyboard covers half the phone, so the page is only as tall as what is left. */
const vv = window.visualViewport;
function fit() {
  // Zoomed in, the visible part says nothing about the keyboard, and following it would tear the page apart.
  const zoomed = (vv?.scale ?? 1) > 1.02, h = zoomed || !vv ? innerHeight : vv.height, keys = !zoomed && h < innerHeight - 90;
  // An iPhone sometimes leaves the page pushed up after its keyboard is gone.
  if (!keys && (scrollY || scrollX || root.scrollTop || document.body.scrollTop)) { scrollTo(0, 0); root.scrollTop = document.body.scrollTop = 0; }
  root.style.setProperty('--h', `${Math.round(h)}px`);
  root.style.setProperty('--top', `${zoomed ? 0 : Math.max(0, Math.round(vv?.offsetTop ?? 0))}px`);
  document.body.classList.toggle('tight', h < 560);
}
vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 350));
// The keyboard takes half a second to come or go, and an iPhone does not always say when it is done.
for (const e of ['focusin', 'focusout']) document.addEventListener(e, () => { for (const ms of [60, 200, 400, 700]) setTimeout(fit, ms); });
for (const e of ['gesturestart', 'gesturechange']) document.addEventListener(e, (x) => x.preventDefault(), { passive: false });
/** Now and then: is the page still where it should be, and is it still ours? A browser that translates it breaks it in pieces. */
setInterval(() => {
  if (document.visibilityState !== 'visible') return;
  fit();
  if (app.querySelector('font') || (view && !app.firstElementChild)) { report('repair', new Error(app.querySelector('font') ? 'translated' : 'empty')); app.textContent = ''; render(); }
}, 1500);
addEventListener('pageshow', (e) => { if (e.persisted) { app.textContent = ''; fit(); render(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; fit(); render(); if (view) awake(); });
fit();
render();
// Somebody who refreshed, or whose phone closed the page, goes straight back into their game.
{ const was = load('in', null); if (ui.at === 'name' && ui.name && was?.room === ui.code && Date.now() - was.at < 15 * 60e3) { ui.room = ui.code; acts.again(); } }
