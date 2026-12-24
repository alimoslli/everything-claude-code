import * as rear from './back.js';
import { NAMES, ROUTES, host, ride } from './cast.js';
import { esc, morph } from './dom.js';
import * as fx from './fx.js';
import { connect, local } from './net.js';
import { GROUPS, PACKS, ROB, choose } from './packs.js';
import qrcode from './qrcode.mjs';
import { SAY } from './sayings.js';
import { SIZES } from './sizes.js';
import * as snd from './sound.js';
import { VOICE } from './voice.js';

const $ = (id) => document.getElementById(id);
const app = $('app'), bar = $('bar'), text = $('text'), num = $('num'), toast = $('toast'), root = document.documentElement;
const sfx = new Proxy(snd.sfx, { get: (o, k) => o[k] ?? (() => {}) });

/* ---------- names and colours ---------- */
const COLOUR = ['#49b3f0', '#ff9a2e', '#7fd058', '#ff6b5b', '#ffd02b', '#b79bff', '#72d3cb', '#ff9ccb', '#e9dcc3', '#b9c1c8', '#6f9cf5', '#d98a4b', '#b7c64a', '#f0788f', '#f7bd7a', '#a58be8', '#4db89c', '#dc9af0', '#cfa970', '#93a9c0'];
/** Twenty rides from ten vehicles: the second ten are the same vehicles in other colours. */
const ride_ = (c) => (c < 10 ? c : (c + 5) % 10);
/** {p} is a player, or a team when they play in teams. say: together, team: in teams, solo: alone. */
const ROUND = {
  grab: { ar: 'إلحق', name: 'El7a2!', say: 'One question, many answers. <b>Type as many as you can.</b> The first {p} to type an answer <b>keeps it</b>.', solo: 'One question, many answers. <b>Type as many as you can.</b>', more: 1 },
  line: { ar: 'كمّل', name: 'Kammel!', say: 'You get a line everybody knows, with <b>one word missing</b>. Type the missing word. The <b>faster</b> you are, the more you get.' },
  brain: { ar: 'نفس الدماغ', name: 'Nafs el dema8', say: 'Same brain. No talking! Type what you think <b>everyone else</b> is typing. 25 for each person who matches you.', team: 'Same brain. No talking! Type the <b>same thing as your partner</b> and you get 100.' },
  vs: { ar: 'ده ولا ده؟', name: 'Da wala da?', say: 'This or that? <b>One of them is right.</b> The <b>faster</b> you tap, the more you get.', team: 'This or that? <b>One of them is right.</b> The <b>faster</b> you tap, the more you get. One tap per team!' },
  last: { ar: 'مين فاضل؟', name: 'Meen fadel?', say: 'Type <b>one new answer every turn</b>. Too slow and you’re out. The last {p} left gets 100 more.', solo: 'Type <b>one answer</b> you haven’t used yet. The time gets shorter and shorter. How long can you last?' },
  near: { ar: 'بالظبط', name: 'Belzabt', say: 'The answer is a number. {near} Exactly right is 50 more.', solo: 'The answer is a number. The <b>closer</b> you are, the more you get.' },
  final: { ar: 'الفاينال', name: 'El final', say: 'Like the first round, but a full minute and <b>everything is worth double</b>.', more: 1 },
};
const NEAR = (n) => (n > 5 ? 'The <b>three closest</b> get 100, 60 and 30.' : n > 2 ? 'The <b>closest</b> gets 100 and 2nd gets 50.' : 'The <b>closest</b> gets 100.');
/** Said once, where it counts: what makes an answer worth more. */
const WORTH = (x) => `<ul class="worth"><li><b>Rare</b>up to ${100 * x}</li><li><b>Fast</b>up to ${30 * x} more</li><li><b>Long</b>${2 * x} a letter</li></ul>`;
const ORD = ['1st', '2nd', '3rd'];
const ord = (n) => ORD[n - 1] ?? `${n}th`;

/* ---------- what this phone remembers ---------- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(`el7a2:${k}`)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(`el7a2:${k}`, JSON.stringify(v)); } catch { /* private mode */ } };
/** Every question this phone has had, oldest first, so that it never gets one twice. A new name when they are renumbered. */
const SEEN = 'seen4';
let seen = load(SEEN, {});
function remember([k, i]) {
  if (seen[k]?.at(-1) === i) return;
  // Another tab, or a game before this one, may have added some.
  seen = { ...load(SEEN, seen) }; seen[k] = [...(seen[k] ?? []).filter((x) => x !== i), i].slice(-1500);
  save(SEEN, seen);
}
/** How many questions in these packs this phone has never had. */
const unseen = (packs) => { const ok = new Set((packs.length ? packs : PACKS.map((_, i) => i)).map((i) => i.toString(36))); return Object.entries(SIZES).reduce((n, [k, a]) => { const had = new Set(seen[k] ?? []); return n + [...a].filter((p, i) => ok.has(p) && !had.has(i)).length; }, 0); };
let key = load('key', '');
if (!/^[a-z0-9]{24}$/.test(key)) { key = Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => (n % 36).toString(36)).join(''); save('key', key); }

const query = new URLSearchParams(location.search);
/** ?v=4&c=game&s=score&n=name: somebody's solo game to beat. The number changes when the questions are renumbered. */
const LINK = '4';
const dare = (() => {
  const c = query.get('c'), s = Number(query.get('s'));
  if (!c || query.get('v') !== LINK || !/^[0-9a-z.]{12,160}$/.test(c) || !(s >= 0 && s < 1e5)) return null;
  return { tape: c, score: s, name: (query.get('n') ?? '').slice(0, 12) || 'Your friend' };
})();
const ui = { at: dare ? 'dare' : 'home', name: load('name', ''), code: (query.get('g') ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4), sheet: '', qr: false, moved: -1, solo: null, lost: false, busy: false, picking: false, packs: choose(load('packs', [])), run: 0, street: Array.from({ length: 10 }, (_, i) => i).sort(() => Math.random() - 0.5).slice(0, 5) };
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
const one = () => (view.mode === 'pairs' ? 'team' : 'player');
/** What is painted on the back of somebody's car: what they earned last game, or what such a car always says. */
const said = ([k, i]) => { const a = SAY[k]; return a[i % a.length]; };
const saying = (c) => { const t = T(c), own = SAY.cars[ride_(c)], road = view.road; return t?.line ? said(t.line) : own[(road + (c > 9 ? 1 : 0)) % own.length]; };
/** The back of a car. It is drawn once it is on the page. */
const back = (c, { line = saying(c), old = null, small = '', cls = '', move = '' } = {}) => { const t = T(c), x = JSON.stringify({ c: ride_(c), colour: COLOUR[c], ar: line[0], line: line[2], old: old?.[0] ?? '', big: t.who.map((w) => w.name).join(' & '), small, people: t.who.length, move }); return `<canvas class="back ${cls}" role="img" aria-label="${esc(`${line[1]}: ${line[2]}`)}" data-back="${esc(x)}" data-keep="${esc(x)}"></canvas>`; };
/** What the man with the whistle says. Everybody in a room reads the same line, and it is a different one every round and every game. */
const fill = (t, x) => esc(t).replace(/\{(\w+)\}/g, (_, k) => x[k] ?? '');
const line_ = (k, i = 0) => { const a = VOICE[k]; if (!a?.length) return null; const step = [5, 7, 11].find((n) => a.length % n) ?? 1; return a[((view?.road ?? 0) * step + (view?.r ?? 0) + i + 99) % a.length]; };
const voice = (k, { pose = 'call', i = 0, x = {}, cls = '' } = {}) => { const l = line_(k, i); return l ? `<div class="voice ${cls}" data-k="v-${k}">${host(pose)}<p><b>${fill(l[0], x)}</b>${l[1] ? `<small>${fill(l[1], x)}</small>` : ''}</p></div>` : ''; };
const route = () => ROUTES[(view?.road ?? 0) % ROUTES.length];
/** Six stops. A game alone has five rounds, so it skips one, and the final is always at the last. */
const stop = (r) => route().stops[r >= view.of - 1 ? 5 : r];
const num_ = (n, { from = n, sign = '', ms = 500, k = '' } = {}) => `<b data-n="${n}" data-from="${from}" data-ms="${ms}"${sign ? ` data-sign="${sign}"` : ''}${k ? ` data-k="${k}"` : ''} data-keep="${n}">${sign && n > 0 ? sign : ''}${num3(n)}</b>`;
const DOTS = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="4" r="2.6"/><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="20" r="2.6"/></svg>';
const menu = () => `<button type="button" class="dots" data-act="menu" aria-label="Menu">${DOTS}</button>`;
const clock = () => `<div class="top"><span class="secs" data-secs>${Math.ceil(left() / 1000)}</span><div class="time"><i></i><span class="rider">${view.me ? car(mine()) : ''}</span>${view.phase === 'play' && view.q.fast ? '<span class="quick" data-quick></span>' : ''}</div>${view.phase === 'play' ? `<span class="pts" id="pts">${num_(view.q.pts?.[mine()] ?? 0, { sign: '+', k: `p${view.r}` })}</span>` : ''}${menu()}</div>`;
/** Where the stick was, and where it goes. */
const GATE = [, [14, 12], [14, 52], [40, 12], [40, 52], [66, 12]];
const stick = (was, gear) => { const [x, y] = GATE[was], [X, Y] = GATE[gear]; return `<svg class="stick" viewBox="0 0 80 64" role="img" aria-label="Gear ${gear}" style="--x:${x}px;--y:${y}px;--X:${X}px;--Y:${Y}px"><path d="M14 12v40M40 12v40M66 12v20M14 32h52"/>${GATE.map(([a, b], i) => `<text x="${a}" y="${b < 30 ? 6 : 62}"${i === gear ? ' class="on"' : ''}>${i}</text>`).join('')}<circle class="knob" r="9"/></svg>`; };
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

/* ---------- packs ---------- */
/** In a few words: what is chosen. An empty choice means everything. */
const chosen = (a) => (!a.length ? 'Everything' : a.length < 3 ? a.map((i) => PACKS[i].n).join(' and ') : `${a.length} packs`);
const picker = () => {
  const now_ = ui.packs;
  return `<h2>Pick your packs</h2>${btn('<span><b>Everything</b>A bit of every pack</span>', 'every', { cls: `pack all${now_.length ? '' : ' on'}` })}
    ${GROUPS.map((g, n) => { const mine_ = PACKS.map((_, i) => i).filter((i) => PACKS[i].g === n), full = now_.length && mine_.every((i) => now_.includes(i)); return `<div class="row"><h3>${g}</h3>${btn(full ? 'None of these' : 'All of these', 'group', { cls: 'link', k: `g${n}`, group: n })}</div>
    <div class="packs g${n}">${mine_.map((i) => btn(`<span><b>${PACKS[i].n}</b>${PACKS[i].s}</span>`, 'pack', { cls: `pack${now_.includes(i) ? ' on' : ''}`, k: `p${i}`, i })).join('')}</div>`; }).join('')}
    <div class="foot">${btn(`Done: ${chosen(now_)}`, 'picked')}</div>`.replace(/class="(pack[^"]*)"/g, (_, c) => `class="${c}" aria-pressed="${/ on$/.test(c)}"`);
};

/* ---------- before the game ---------- */
const before = {
  home: () => `<div class="mid">
      <h1 class="plate logo" aria-label="El7a2!"><small dir="ltr" aria-hidden="true"><span>EGYPT</span><span lang="ar">مصر</span></small><strong aria-hidden="true">El<i>7</i>a<i>2</i>!</strong><span class="under" aria-hidden="true" lang="ar"><b>١٠٠</b><b dir="rtl">ا ل ح ق</b></span></h1>
      <p class="lead">A fast quiz for you and your friends, everyone on their own phone. Type answers before the others do, then take their points.</p></div>
    <div class="road" aria-hidden="true">${ui.street.map((c, i) => `<button type="button" tabindex="-1" data-act="beep" data-c="${c}" style="--i:${i};animation-delay:${-[0, 2.6, 4.9, 1.4, 5.2][i]}s;animation-duration:${[7, 7, 7, 5.6, 5.6][i]}s">${car(c)}</button>`).join('')}</div>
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
    const best = load('best', 0), n = unseen(ui.packs);
    return `<div class="mid"><h1>Play alone</h1><p class="lead">Five rounds, about 4 minutes, and it gets harder as you go. Then send your score to a friend.</p>${ui.stale ? '<p class="lead">That challenge was from the old questions. Start a new one!</p>' : ''}<p class="lead">${n > 40 ? `<b>${num3(n)} questions</b> you haven’t seen yet${ui.packs.length ? ' in these packs' : ''}.` : ui.packs.length ? 'You’ve seen nearly everything in these packs. Add some more!' : 'You’ve seen nearly everything! The oldest ones come back first.'}${best ? ` Your best is <b>${num3(best)}</b>.` : ''}</p>${voice('solo', { i: ui.street[0] })}</div>
    <div class="foot">${btn(`Packs: ${chosen(ui.packs)}`, 'packs', { cls: 'big soft' })}${btn('Play', 'random')}${btn('Back', 'home', { cls: 'link' })}</div>`;
  },
  dare: () => `<div class="mid"><h1>${esc(dare.name)} got ${num3(dare.score)}</h1><p class="lead">Can you beat that? You get exactly the same questions. It takes about 4 minutes.</p></div>
    <div class="foot">${btn(`Beat ${esc(dare.name)}`, 'accept')}${btn('Not now', 'home', { cls: 'link' })}</div>`,
  gone: () => `<div class="mid"><h1>Oops</h1><p class="lead">${esc(ui.why)}</p></div><div class="foot">${ui.again ? btn('Back to the game', 'again') : ''}${btn('Home', 'home', { cls: 'big soft' })}</div>`,
  wait: () => '<div class="mid"><h1>One second…</h1></div>',
};

/* ---------- the room before it starts ---------- */
function lobby() {
  const me = view.me, all = view.teams.flatMap((t) => t.who), n = all.length, pairs = view.mode === 'pairs';
  const empty = COLOUR.map((_, c) => c).filter((c) => !T(c) && (!pairs || c < 10)), free = pairs ? empty[0] : undefined;
  const alone = view.teams.filter((t) => t.who.length === 1), last = [...view.teams].sort((a, b) => Math.max(...b.who.map((w) => w.id)) - Math.max(...a.who.map((w) => w.id)))[0], ready = view.teams.length > 1;
  return `<div class="row"><span class="me">${n < 2 ? 'Up to 20 players' : `${n} players${pairs ? ', in teams of two' : ''}`}</span>${menu()}</div>
    ${ui.qr ? qr(ui.room) : `<div class="plate code"><small><span>EL7A2</span><span lang="ar">إلحق</span></small><strong>${[...ui.room].map((x) => `<span>${x}</span>`).join('')}</strong></div>`}
    <div class="two">${btn('Send the link', 'share', { cls: 'big soft' })}${btn(ui.qr ? 'Show the code' : 'Show a QR code', 'qr', { cls: 'big soft' })}</div>
    ${n < 2 ? '<p>Everyone opens the link on their own phone.</p>' : n > 8 ? '' : voice(ready && n > 3 && n % 4 === 0 ? 'ready' : 'join', { i: n, x: { name: esc(last.who.at(-1).name) } })}
    ${pairs ? '<p>Sit next to your partner: <b>tap a team to move</b>.</p>' : ''}
    ${!pairs && me && empty.length ? `<div class="garage"><p><b>Change your car</b></p><div>${empty.map((c) => btn(car(c, 'sleep'), 'sit', { cls: 'spare', k: `e${c}`, c, 'aria-label': 0 }).replace(' data-aria-label="0"', ` aria-label="${NAMES[ride_(c)]}"`)).join('')}</div></div>` : ''}
    <ul class="seats bays">${view.teams.map((t) => { const us = t.c === me?.c; return `<li data-k="t${t.c}">${btn(`<span class="car" data-c="${t.c}">${car(t.c, t.who.some((w) => w.on) ? '' : 'sleep')}</span><span>${names(t.c)}<small>${pairs && t.who.length === 1 ? 'needs a partner' : us ? 'tap to honk' : NAMES[ride_(t.c)]}</small></span>`, us ? 'honk' : 'sit', { cls: `pick seat${us ? ' on' : ''}`, k: `s${t.c}`, c: t.c, off: !pairs && !us }).replace('class="', `style="--c:${COLOUR[t.c]}" class="`)}</li>`; }).join('')}
      ${free !== undefined && me && T(me.c)?.who.length > 1 ? `<li data-k="free">${btn(`<span class="car">${car(free, 'sleep')}</span><span>New team<small>${NAMES[ride_(free)]}</small></span>`, 'sit', { cls: 'pick seat free', k: 'sf', c: free }).replace('class="', `style="--c:${COLOUR[free]}" class="`)}</li>` : ''}</ul>
    ${me?.boss ? all.filter((w) => !w.on).map((w) => btn(`${esc(w.name)} isn’t here. Remove them`, 'kick', { cls: 'link', k: `x${w.id}`, id: w.id })).join('') : ''}
    <div class="foot">${me?.boss ? `
      ${pairs && !ready && n > 1 ? '<p class="center">You need at least two teams.</p>' : alone.length && pairs && ready ? '<p class="center">Someone has no partner. They can tap a team to make a three.</p>' : ''}
      <div class="two">${btn(`Packs: ${chosen(view.packs)}`, 'packs', { cls: 'big soft' })}${pairs ? btn('Mix the teams', 'mix', { cls: 'big soft', off: n < 3 }) : btn('Play in teams', 'mode', { cls: 'big soft', off: n < 4 })}</div>
      ${pairs ? btn('Back to everyone for themselves', 'mode', { cls: 'link' }) : ''}
      ${btn(ready ? 'Start' : 'Waiting for players', 'start', { off: !ready })}` : `<p class="lead center">Packs: <b>${chosen(view.packs)}</b></p><p class="lead center">${esc(view.host)} starts the game when everyone is in.</p>`}</div>`;
}

/* ---------- the rounds ---------- */
function intro() {
  const k = view.kind, R = ROUND[k], q = view.q, pairs = view.mode === 'pairs' && !view.solo, [en, ar] = stop(view.r);
  const say = ((view.solo && R.solo) || (pairs && T(mine())?.who.length > 1 && R.team) || R.say).replace('{p}', one()).replace('{near}', NEAR(view.teams.length));
  const ban = view.gear > 2 && ['grab', 'last', 'final'].includes(k);
  return `${clock()}<div class="mid">
    <div class="sign"><div><small>${view.r + 1 === view.of ? 'Last stop' : `Stop ${view.r + 1} of ${view.of}`}</small><strong>${esc(en)}</strong><strong lang="ar" dir="rtl">${esc(ar)}</strong></div>${stick(view.was, view.gear)}</div>
    ${plate('١٢٣٤٥٦٧٨٩'[view.r], R.ar)}<div class="row"><h1>${R.name}</h1></div><p class="from">From <b>${PACKS[q.pack].n}</b></p><p class="lead">${say}${ban ? ' <b>The obvious answers are banned now.</b>' : ''}</p>${R.more ? WORTH(k === 'final' ? 2 : 1) : ''}${view.solo || view.r && k !== 'final' && view.gear <= view.was ? '' : voice(k === 'final' ? 'final' : view.r ? 'gear' : 'start')}</div>
    <div class="foot">${q.set || !view.me ? `<p class="lead center">${view.solo ? 'Go!' : `${q.ready} of ${q.on} ready`}</p>` : btn('I’m ready', 'ready')}</div>
    <div class="lights" aria-hidden="true"><div><i></i><i></i><i></i></div></div>`;
}
function note() {
  const n = view.me?.note;
  if (!n) return '<p class="note"></p>';
  const t = n.text ? `“${esc(n.text)}”` : '', by = n.t !== undefined && n.t !== mine() ? tag(n.t) : '';
  const say = {
    yes: `<span>${esc(n.text ?? '')} <b>+${n.pts}</b></span>${n.base ? `<small>${view.kind === 'final' ? 'double ' : ''}${n.base}${n.fast ? ` + ${n.fast} fast` : ''} + ${n.long} long</small>` : ''}${ui.run > 2 ? `<span class="run">${ui.run} in a row!</span>` : ''}`, taken: `${esc(n.text ?? '')}: too late ${by}`, have: `You already have ${esc(n.text ?? '')}`, off: `${t} isn’t on the list`, which: `${t}: which one? Type more of it`,
    no: `Not ${t}`, more: `${t} is part of it. Type the whole name`, nan: 'Type a number', banned: `${esc(n.text ?? '')} is banned. Everybody says that!`, sent: 'Sent. You can still change it', safe: `<span>${esc(n.text ?? '')}. You’re safe! <b>+${n.pts}</b></span>`, blocked: `<span>You took ${esc(n.text ?? '')} from them</span>`,
  }[n.k];
  return `<p class="note ${['yes', 'safe', 'blocked'].includes(n.k) ? 'yes' : ''}" data-k="n${n.n}">${say}</p>`;
}
const chip = (h, k) => `<span class="tag ${h.t === mine() ? 'mine' : ''}" data-k="${esc(k ?? h.a)}" style="--c:${COLOUR[h.t]}"><span>${esc(h.a)}</span>${h.p ? `<b>${h.p}</b>` : ''}</span>`;
const banned = (q) => (q.ban?.length ? `<p class="ban"><b>Banned</b>${q.ban.map((x) => `<s>${esc(x)}</s>`).join('')}</p>` : '');
const chips = (hits, cls = '') => `<div class="chips ${cls}">${[...hits].reverse().map((h) => chip(h)).join('')}</div>`;
const missed = (a) => (a.length ? `<p><b>Nobody said</b></p><div class="chips still">${a.map((m, i) => `<span class="tag plain" style="--i:${i}"><span>${esc(m.a ?? m)}</span>${m.p ? `<b>${m.p}</b>` : ''}</span>`).join('')}</div>` : '');
/** Teams and what they made this round, best first. */
const made = (pts, word = '') => {
  const t = [...view.teams].map((x) => ({ c: x.c, n: pts[x.c] ?? 0 })).sort((a, b) => b.n - a.n), top = t[0]?.n;
  return `<ul class="rows ${t.length > 6 ? 'many two' : ''}">${t.map((x) => `<li data-k="m${x.c}" class="${x.n && x.n === top ? 'win' : ''}"><span class="car">${car(x.c, x.n && x.n === top ? 'happy' : x.n ? '' : 'sad')}</span>${tag(x.c)}${x.n ? num_(x.n, { from: 0, sign: '+', ms: 700 }) : `<b>${word || '0'}</b>`}</li>`).join('')}</ul>`;
};
const fight = (label, options) => `<div class="ask"><p>${label}</p>${options.map((x) => btn(`“${esc(x)}” should count`, 'claim', { k: `f${x}`, text: x })).join('')}</div>`;
const asked = () => { const c = view.q.claims.filter((x) => !x.done); return c.length ? `<p class="lead"><b>Going to a vote:</b> ${c.map((x) => `“${esc(x.text)}”`).join(', ')}</p>` : ''; };

/** A line with its gap, or with the word in it. */
const gap = (t, a) => esc(t).split('___').join(a ? `<mark>${esc(a)}</mark>` : '<i class="gap"></i>');
const line = (q) => `<p class="q">${gap(q.q, q.a)}</p>${q.ar ? `<p class="q ar" lang="ar" dir="rtl">${gap(q.ar, q.aa || q.a)}</p>` : ''}`;

const play = {
  list() {
    const q = view.q;
    return `${clock()}<p class="q">${esc(q.q)}</p>${banned(q)}
      <div class="left">${q.left.some((x) => x[1]) ? `<i>Answers left</i>${q.left.map(([p, n]) => `<span class="${n ? '' : 'none'}"><b>${n}</b> at ${p}</span>`).join('')}` : '<span class="gone">The famous ones are gone. Others still count!</span>'}</div>
      ${chips(q.hits)}${note()}`;
  },
  line() {
    const q = view.q, i = q.got.findIndex((g) => g.t === mine());
    return `${clock()}<p class="row"><span><b>${esc(q.k)}</b></span><span>${q.i + 1} of ${q.count}</span></p>${line(q)}${q.hint ? `<p class="hint">${esc(q.hint)}</p>` : ''}
      <div class="chips still">${q.got.map((g, j) => tag(g.t, `<b>+${g.pts}</b>`, g.t === mine() ? 'mine' : '')).join('')}</div>${i >= 0 ? `<p class="note yes"><span>${view.solo ? `Yes! +${q.got[i].pts}` : `You were ${ord(i + 1)}! +${q.got[i].pts}`}</span></p>` : note()}`;
  },
  brain() {
    const q = view.q, us = T(mine())?.who ?? [], here = view.teams.flatMap((t) => t.who).filter((w) => w.on);
    return `${clock()}<p class="row"><span><b>${us.length < 2 ? 'Match everyone' : 'Match your partner'}. No talking!</b></span><span>${q.i + 1} of ${q.count}</span></p><p class="q">${esc(q.q)}</p>
      ${q.mine ? `<p class="lead">You said <b>${esc(q.mine)}</b></p>` : ''}<p>${us.length < 2 ? `${here.filter((w) => q.done.includes(w.id)).length} of ${here.length} have answered.` : us.filter((w) => w.id !== view.me?.id).map((w) => `${esc(w.name)} ${q.done.includes(w.id) ? 'has answered.' : 'is thinking…'}`).join(' ')}</p>${note()}`;
  },
  near() {
    const q = view.q;
    return `${clock()}<p class="row"><span><b>${view.solo ? 'How close can you get?' : 'Closest wins'}</b></span><span>${q.i + 1} of ${q.count}</span></p><p class="q">${esc(q.q)}</p>
      ${q.mine ? `<p class="lead">${q.mine.by === view.me?.id ? 'You' : person(q.mine.by)} said <b>${num3(q.mine.v)}</b></p>` : ''}${view.solo ? '' : `<p>${q.done.length} of ${view.teams.length} have answered.</p>`}${note()}`;
  },
  last() {
    const q = view.q, inside = q.in.includes(mine());
    return `${clock()}<p class="q">${esc(q.q)}</p>${banned(q)}
      ${view.solo ? `<p class="lead"><b>${q.hits.length}</b> so far</p>` : view.teams.length > (document.body.classList.contains('tight') ? 2 : 6) ? `<p><b>${q.in.length} still in</b></p><div class="stand cars">${[...view.teams].sort((a, b) => q.in.includes(b.c) - q.in.includes(a.c)).map((t) => `<span class="car ${q.in.includes(t.c) ? (q.safe.includes(t.c) ? 'in' : '') : 'out'}" data-k="z${t.c}" title="${esc(t.who.map((w) => w.name).join(' & '))}">${car(t.c, q.in.includes(t.c) ? (q.safe.includes(t.c) ? 'happy' : 'scared') : 'dead')}</span>`).join('')}</div>` : `<div class="stand">${view.teams.map((t) => tag(t.c, q.safe.includes(t.c) ? '<b>safe</b>' : '', q.in.includes(t.c) ? (q.safe.includes(t.c) ? 'in' : '') : 'out')).join('')}</div>`}
      ${!inside && view.me ? `<p>${q.blocked ? 'Wait for the next go.' : '<b>You’re out.</b> Now use up their answers: type one before they do.'}</p>` : ''}${chips(q.hits)}${note()}`;
  },
};
play.vs = () => {
  const q = view.q;
  return `${clock()}<p class="row"><span><b>Which one?</b></span><span>${q.i + 1} of ${q.count}</span></p><p class="q">${esc(q.q)}</p>${sides(q)}<p class="note">${q.mine === null ? '' : view.solo || q.by === view.me?.id ? 'Locked in.' : `${person(q.by)} tapped for ${T(mine())?.who.length > 2 ? 'your team' : 'both of you'}.`}</p>`;
};
const sides = (q, done) => `<div class="vs" data-k="vs${view.r}.${q.i}">${q.two.map((x, i) => `${btn(`<span>${esc(x)}</span>${done ? `<span class="bets">${q.res.filter((b) => b.v === i).map((b) => `<span class="car">${car(b.t, b.ok ? 'happy' : 'sad')}</span>`).join('')}</span>` : ''}`, 'side', { cls: `side s${i}${q.mine === i ? ' on' : ''}${done ? (q.right === i ? ' right' : ' wrong') : ''}`, k: `s${i}`, i, off: done || q.mine !== null || !view.me })}`).join('<i class="or" lang="ar">ولّا</i>')}</div>`;
play.grab = play.final = play.list;

const show = {
  list() {
    const q = view.q;
    return `${clock()}<div class="bas" aria-hidden="true">${host('stop')}<b>BAS.</b></div>${view.solo ? `<h2>+${q.pts[mine()] ?? 0}</h2>` : ''}${view.solo ? chips(q.hits, 'still') : made(q.pts)}
      ${q.can && q.off.length ? fight('Not on our list. Was one of these right? Everyone else votes. One try per round.', q.off.slice(-3)) : ''}${asked()}${missed(q.missed)}
      ${view.solo ? `<div class="foot">${btn('Next', 'skip')}</div>` : ''}`;
  },
  line() {
    const q = view.q;
    return `${clock()}<p class="row"><span><b>${esc(q.k)}</b></span><span>${q.i + 1} of ${q.count}</span></p>${line(q)}<div class="chips still">${q.got.map((g, j) => tag(g.t, `<b>+${g.pts}</b>`, g.t === mine() ? 'mine' : '')).join('') || '<p class="lead">Nobody got it.</p>'}</div>`;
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
    return `${clock()}<h1>${q.dead ? 'Nobody had one!' : out.length ? 'Out!' : 'Everyone’s safe'}</h1>${out.length && !q.dead ? `<div class="crash">${out.slice(0, 6).map((c) => `<span class="car">${car(c, 'dead')}</span>`).join('')}</div><div class="chips still">${out.map((c) => tag(c, '', c === mine() ? 'mine' : '')).join('')}</div>${voice('out', { pose: 'stop', i: q.i, x: { team: names(out[0]) } })}` : ''}
      ${q.over && !q.claims.some((c) => !c.done) ? `<p class="lead"><b>Still standing:</b></p><div class="chips still">${q.in.map((c) => tag(c, '<b>+100</b>', c === mine() ? 'mine' : '')).join('')}</div>` : `<p class="lead">${q.claims.some((c) => !c.done) ? 'The vote decides if they stay in.' : `${q.in.length} still in. Less time now.`}</p>`}
      ${q.can && q.off.length ? fight('Not on our list. Were you right? Everyone else votes. One try per round.', q.off.slice(-2)) : ''}${asked()}${q.over ? missed(q.missed) : ''}`;
  },
};
show.vs = () => {
  const q = view.q, us = q.res.find((x) => x.t === mine());
  return `${clock()}<p class="row"><span><b>${us?.ok ? `Yes! +${us.pts}` : us ? 'No way!' : view.me ? 'Too slow!' : ''}</b></span><span>${q.i + 1} of ${q.count}</span></p><p class="q">${esc(q.q)}</p>${sides(q, true)}<p class="lead fact">${esc(q.note)}</p>`;
};
show.grab = show.final = show.list;

function vote() {
  const q = view.q, k = view.kind, now_ = q.claims.map((c, i) => ({ ...c, n: i })).filter((c) => c.i === q.i);
  const about = (c) => (k === 'brain' ? `${tag(c.t)} says these are the same: <b>${esc(c.text)}</b>${q.told ? '' : ` (+${c.pts})`}` : `${tag(c.t)} typed <b>“${esc(c.text)}”</b>. ${q.told ? '' : k === 'last' ? 'If it’s right, they stay in.' : `Is it right? (+${c.pts})`}`);
  const dots = (c, ok) => c.v.filter((x) => x.ok === ok).map((x) => `<span class="car">${car(x.t, ok ? 'happy' : 'sleep')}</span>`).join('');
  const press = (c, ok) => btn(ok ? 'It counts' : 'No way', 'vote', { k: `${ok ? 'y' : 'n'}${c.n}`, i: c.n, ok: ok ? 1 : '', cls: `big soft${c.mine === ok ? ' on' : ''}` }).replace('class="', `aria-pressed="${c.mine === ok}" class="`);
  return `${clock()}<h1>${!q.told ? 'Does it count?' : now_.length > 1 ? 'The verdict' : now_[0]?.ok ? 'It counts!' : 'No way!'}</h1><p class="q">${esc(q.q ?? '')}</p>${now_.map((c) => `<div class="ask ${q.told ? (c.ok ? 'good' : 'bad') : ''}" data-k="c${c.n}"><p>${about(c)}</p>${q.told ? `<p class="stamp">${c.ok ? (k === 'last' ? 'Still in!' : `+${c.pts}`) : 'Rejected'}</p>` : c.t === mine() || !view.me ? '<p><b>Convince them!</b></p>' : `<div class="two">${press(c, true)}${press(c, false)}</div>`}<div class="votes"><span>Yes</span>${dots(c, true)}<span>No</span>${dots(c, false)}</div></div>`).join('')}${q.told ? voice(now_[0]?.ok ? 'votePass' : 'voteFail', { pose: now_[0]?.ok ? 'bow' : 'stop', x: { team: names(now_[0]?.t) } }) : '<p>If it’s a draw, it counts.</p>'}`;
}
function rob() {
  const { by, tie } = view.q.rob, w = one();
  if (by !== mine()) return `${clock()}<div class="mid"><div class="solo-car rev">${car(by, 'angry')}</div><div>${tag(by, '', 'big-tag')}</div><h1>${tie ? 'gets to choose' : 'won the round'}</h1><p class="lead">${tie ? `It was a draw, so the ${w} with fewer points chooses. ` : ''}They’re taking ${ROB} points from one ${w}. <b>Don’t let it be you!</b></p></div>`;
  return `${clock()}<h1>Cut someone off</h1><p class="lead">${tie ? 'It was a draw and you have fewer points, so you choose.' : 'You won the round.'} Take ${ROB} points from:</p><ul class="seats ${view.teams.length > 5 ? '' : 'wide'}">${[...view.teams].filter((t) => t.c !== by).sort((a, b) => b.p - a.p).map((t) => `<li data-k="r${t.c}">${btn(`<span class="car">${car(t.c, t.p ? 'scared' : 'sleep')}</span><span>${names(t.c)}</span><b>${t.p}</b>`, 'rob', { cls: 'pick row1', k: `r${t.c}`, c: t.c, off: !t.p }).replace('class="', `style="--c:${COLOUR[t.c]}" class="`)}</li>`).join('')}</ul>`;
}
/** Their car's own saying one time, and something every car says when it leaves with your points the next. */
const leaving = (c) => (T(c).line || view.r % 2 === 0 ? saying(c) : said(['took', view.road + view.r]));
/** Whoever loses the points looks at the back of the car that has them. */
function robbed() {
  const { by, from, n } = view.q.rob;
  if (from === mine()) return `<div class="behind"><p class="lead"><b>${names(by)} took ${n} from you</b></p>${back(by, { line: leaving(by), small: `+${n}`, cls: 'gone' })}</div>`;
  return `${clock()}<div class="mid"><div class="road duel"><span class="car a" id="thief">${car(by, 'happy')}</span><span class="car b" id="victim">${car(from, 'sad')}</span></div><div>${tag(by, '', 'big-tag')}</div><p class="lead">took</p><p class="took">${num_(n, { from: 0, ms: 900, k: 'took' })}</p><p class="lead">from</p><div>${tag(from, '', 'big-tag')}</div>${voice('take', { pose: 'point', x: { team: names(by), victim: names(from), points: n } })}</div>`;
}

function road(final) {
  const t = [...view.teams].sort((a, b) => b.p - a.p), max = Math.max(400, ...t.map((x) => Math.max(x.p, x.was))) * 1.04, go = ui.moved === view.r || final;
  const mood = (x, i) => (final ? (x.p === t[0].p ? 'happy' : i === t.length - 1 ? 'sad' : '') : x.p > x.was ? 'happy' : x.p < x.was ? 'sad' : '');
  return `<div class="road ${ui.driving ? 'driving' : ''} ${t.length > 12 ? 'crowd' : t.length > 8 ? 'nine' : t.length > 5 ? 'six' : t.length < 5 ? 'four' : ''}">${t.map((x, i) => `<div class="lane" data-k="l${x.c}"><p><span>${names(x.c)}</span><b>${!final && x.p !== x.was ? `<i>${x.p > x.was ? '+' : '−'}${Math.abs(x.p - x.was)}</i> ` : ''}${num_(go ? x.p : x.was, { ms: 1700, k: `n${x.c}` })}</b></p><div class="car${x.c === mine() ? ' me' : ''}" data-c="${x.c}"${x.c === mine() ? ' data-act="honk"' : ''} style="--x:${((go ? x.p : x.was) / max).toFixed(4)}">${car(x.c, go ? mood(x, i) : '')}</div></div>`).join('')}</div>`;
}
function score() {
  const t = [...view.teams].sort((a, b) => b.p - a.p), i = t.findIndex((x) => x.c === mine()), next = view.r + 2 === view.of, us = t[i], up = us && t.filter((x) => x.p > us.p), ahead = up?.at(-1), tied = us && t.filter((x) => x.p === us.p).length > 1;
  return `<div class="row"><h2>${esc(route().n)}</h2>${menu()}</div>${road()}
    <p class="lead">${!us ? '' : !ahead ? (tied ? 'It’s a draw for 1st place.' : `You’re in front by ${us.p - (t[1]?.p ?? 0)}.`) : `You’re ${ord(up.length + 1)}, ${ahead.p - us.p} behind ${names(ahead.c)}.`}</p>
    <div class="foot"><p class="center">Next stop: <b>${esc(stop(view.r + 1)[0])}</b>${next ? '. The final, and everything is worth double.' : ''}</p>${view.me?.boss ? btn(next ? 'Start the final' : 'Next round', 'next') : `<p class="lead center">${esc(view.host)} starts the next round.</p>`}</div>`;
}
/** Why somebody got this saying on the back. */
const WHY = {
  win: () => 'Won the game', lose: () => 'Came last', took: (x) => `Took ${x} from the others`, robbed: (x) => `Lost ${x} to the others`, rare: (x) => `Found “${x}”`, match: (x) => `Matched ${x} times`, vote: (x) => (x > 1 ? `Won ${x} arguments` : 'Won the argument'), wrong: (x) => `${x} wrong answers`, slow: (x) => `Too late ${x} times`, comeback: (x) => `Came back from ${ord(x)}`, any: () => '',
};
const painted = (c, o = {}) => { const p = view.q.paint.find((x) => x.c === c), t = T(c); return `<figure data-k="b${c}">${back(c, { old: p.had ? said(p.had) : SAY.cars[ride_(c)][view.road % SAY.cars[ride_(c)].length], small: num3(t.p), ...o })}${WHY[p.k](p.x) && !view.solo ? `<figcaption>${esc(WHY[p.k](p.x))}</figcaption>` : ''}</figure>`; };
function end() {
  const t = [...view.teams].sort((a, b) => b.p - a.p), win = t.filter((x) => x.p === t[0].p), us = T(mine());
  if (view.solo) return aloneEnd(t[0].p);
  return `<div class="row"><p class="lead">${win.length > 1 ? 'A draw!' : win[0].who.length > 1 ? 'The winners' : 'The winner'}</p>${menu()}</div>${win.map((x) => `<div class="champ"><span class="car dance">${car(x.c, 'happy')}</span>${tag(x.c, '', 'big-tag')}</div>`).join('')}${win.some((x) => x.c === mine()) || !view.me ? voice('win', { pose: 'bow', x: { team: names(win[0].c) } }) : voice('lose', { pose: 'shrug', x: { team: names(win[0].c) } })}
    ${us ? `<h2>Painted on your car tonight</h2>${painted(us.c, { move: 'paint' })}${btn('Send it to the group', 'picture', { cls: 'big soft' })}` : ''}${road(true)}
    <h2>And on the others</h2><div class="backs">${t.filter((x) => x.c !== us?.c).map((x) => painted(x.c)).join('')}</div>
    <div class="foot">${view.me?.boss ? `${btn('Play again', 'start')}<div class="two">${btn('Change packs', 'packs', { cls: 'big soft' })}${btn('Waiting room', 'lobby', { cls: 'big soft' })}</div>` : `<p class="lead center">${esc(view.host)} can start another game.</p>`}</div>`;
}
function aloneEnd(p) {
  const s = ui.solo ?? {}, beat = s.dare ? p - s.dare.score : 0;
  return `<div class="mid"><h1>${num_(p, { from: 0, ms: 1400, k: 'total' })}</h1><p class="lead">You got to <b>gear ${view.q.top}</b>. ${s.dare ? (beat > 0 ? `You beat ${esc(s.dare.name)} by ${beat}!` : beat === 0 ? `Exactly the same as ${esc(s.dare.name)}.` : `${esc(s.dare.name)} got ${num3(s.dare.score)}.${beat > -150 ? ' So close.' : ''}`) : s.record ? 'Your best so far!' : `Your best is ${num3(load('best', 0))}.`}</p>${painted(mine(), { move: 'paint' })}</div>
    <div class="foot">${btn('Challenge a friend', 'challenge')}<div class="two">${btn('Play again', 'random', { cls: 'big soft' })}${btn('Send the picture', 'picture', { cls: 'big soft' })}</div>${btn('Home', 'home', { cls: 'link' })}</div>`;
}
const sheet = () => {
  const running = view?.ends > 0;
  return `<div class="sheet" data-act="shut" data-k="sheet"><div>${btn(snd.isMuted() ? 'Turn sound on' : 'Turn sound off', 'mute')}${view?.me?.boss && running ? btn(view.paused ? 'Continue' : 'Pause', 'pause') : ''}${view?.me?.boss && !view.solo && !['lobby', 'end'].includes(view.phase) ? btn(view.mode === 'pairs' ? 'Stop and change teams' : 'Stop and go to the waiting room', 'lobby', { cls: 'big soft' }) : ''}${btn('Leave the game', 'leave', { cls: 'big soft' })}${btn('Close', 'shut', { cls: 'link' })}</div></div>`;
};

/* ---------- drawing ---------- */
function render() {
  let html;
  const p = view?.phase;
  if (ui.picking) html = picker();
  else if (!view) html = before[ui.at]();
  else if (!view.me && p !== undefined) html = before.wait();
  else if (p === 'lobby') html = lobby();
  else if (p === 'intro') html = intro();
  else if (p === 'play') html = play[view.kind]();
  else if (p === 'show') html = show[view.kind]();
  else html = { vote, rob, robbed, score, end }[p]();
  app.className = ui.picking ? 'picking' : view ? p : ui.at;
  morph(app, html + (ui.sheet ? sheet() : ''));
  backs();
  fx.run(app, p === 'score' || p === 'robbed' || p === 'end' ? (i) => sfx.coin(i) : null);
  root.style.setProperty('--bg', view?.me ? COLOUR[view.me.c] : '#49b3f0');
  document.querySelector('meta[name=theme-color]').content = view?.me ? COLOUR[view.me.c] : '#49b3f0';
  document.body.classList.toggle('paused', !!view?.paused);
  typing();
}
/** Draws every back that is new on the page, and moves the ones that move. */
const drawn = new WeakMap();
function backs() {
  for (const e of app.querySelectorAll('canvas[data-back]')) {
    if (drawn.get(e) === e.dataset.back) continue;
    const mark = e.dataset.back, x = JSON.parse(mark), put = (o) => { if (e.isConnected && drawn.get(e) === mark) rear.show(e, { ...x, ...o }); };
    drawn.set(e, mark);
    const go = () => { if (x.move !== 'paint' || fx.still()) return put({ t: 1 }); put({ t: 0 }); brush(e, put); };
    if (document.fonts.check('64px Lalezar', 'اA')) go(); else rear.fonts().then(go);
  }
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
/** The box you type in lives outside the redrawn part, so the keyboard stays up between questions. */
function typing() {
  const p = view?.phase, k = view?.kind, on = !!view?.me && !ui.sheet, more = (p === 'show' || p === 'vote') && (k === 'last' || (['line', 'brain', 'near'].includes(k) && view.q.i + 1 < view.q.count));
  const open = on && p === 'play' && k !== 'vs', ghost = on && !open && ((p === 'intro' && k !== 'vs' && (view.q.set || ui.set === view.r)) || more);
  const box = k === 'near' ? num : text, other = box === num ? text : num;
  const had = document.activeElement === other;
  bar.hidden = !open && !ghost;
  bar.classList.toggle('ghost', ghost);
  box.hidden = false;
  if (had) box.focus({ preventScroll: true });
  other.hidden = true;
  if (bar.hidden && (document.activeElement === text || document.activeElement === num)) document.activeElement.blur();
  if (open) box.placeholder = view.paused ? 'The clock is stopped' : k === 'near' ? 'Your number' : k === 'last' && view.q.safe.includes(mine()) ? 'You’re safe' : k === 'line' ? (view.q.got.some((g) => g.t === mine()) ? 'You got it!' : 'The missing word') : 'Type here';
  document.body.classList.toggle('typing', open);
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
  const hot = s <= 5 && (['play', 'rob'].includes(view.phase) || (view.phase === 'vote' && !view.q.told));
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
  if (turned) { later.forEach(clearTimeout); later = []; ui.driving = false; if (v.phase === 'intro' || v.kind === 'last' || (v.phase === 'play' && !v.q.i)) ui.run = v.phase === 'play' && v.q.i ? ui.run : 0; }
  if (n && (n.n !== was?.n || n.k !== was?.k)) {
    if (n.k === 'yes') { sfx.hit(worth(n), ui.run); ui.run += 1; snd.buzz(30); }
    if (n.k === 'safe' || n.k === 'blocked') { sfx.safe(); snd.buzz(30); }
    if (n.k === 'more') sfx.late();
    if (n.k === 'taken' || n.k === 'have') { sfx.late(); snd.buzz([20, 40, 20]); shake(); }
    if (['off', 'no', 'nan', 'banned'].includes(n.k)) { ui.run = 0; sfx.no(); shake(); }
  }
  if (v.phase === 'play' && v.q.hint && !old?.q?.hint) sfx.hint();
  if (v.phase === 'vote' && v.q.told && !old?.q?.told) { const won = v.q.claims.some((x) => x.i === v.q.i && x.ok); if (won) sfx.yes(); else sfx.nope(); snd.buzz(won ? 60 : [120, 60, 120]); }
  if (!turned) return;
  lastSec = -1;
  document.body.dataset.light = '';
  text.value = num.value = '';
  if (v.phase === 'intro') { sfx.slam(); if (v.gear > v.was) setTimeout(() => { if (view?.phase === 'intro') sfx.gear(v.gear); }, 450); }
  if (v.phase === 'play') { if (v.q.i) sfx.whoosh(); else sfx.start(); snd.buzz(80); }
  if (v.phase === 'show') { heard(v, c); snd.buzz([60, 60, 60]); }
  if (v.phase === 'vote' && !v.q.told) sfx.roll();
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
  if (k === 'line') { if (q.got.length) sfx.slam(); else sfx.zero(); return; }
  if (k === 'vs') { if (us?.ok) { sfx.hit(us.pts > 80 ? 3 : 2, ui.run); ui.run += 1; } else { ui.run = 0; sfx.no(); } return; }
  if (k === 'near') { sfx.roll(); setTimeout(() => { if (view?.phase === 'show') { if (us?.exact) sfx.hit(4, 6); else if (us?.pts) sfx.hit(3, 2); else sfx.slam(); } }, 900); return; }
  if (k === 'brain') { if (us?.pts) sfx.yes(); else sfx.nope(); return; }
  if (k === 'last') { if (q.dead) sfx.zero(); else if (q.fell?.length) sfx.out(); else sfx.safe(); return; }
  sfx.whistle();
}
/** After the new screen is drawn: what moves on it. */
function scene(old, v) {
  const turned = !old || old.phase !== v.phase || old.r !== v.r || old.q?.i !== v.q?.i, n = v.me?.note, was = old?.me?.note, c = v.me?.c, el = (q) => app.querySelector(q), mineColour = COLOUR[c] ?? '#ffd02b';
  if (n && n.k === 'yes' && (n.n !== was?.n || was?.k !== 'yes')) {
    const t = worth(n), pts = $('pts');
    fx.fly(`+${n.pts}`, bar, pts, `t${t}`).then(() => { fx.hop(pts, 1.4); fx.burst(pts, { n: 4 + t * 4, power: 0.5 + t * 0.12, colours: ['#fff', '#ffd02b', '#16181c'] }); });
    if (t > 2) fx.burst(bar, { n: 10 + t * 5, up: 260, wide: 120, colours: ['#fff', '#ffd02b'] });
    if (t === 4) { fx.flash('#ffd02b', 0.55); fx.burst(bar, { k: 'star', n: 9, up: 420, wide: 130, colours: ['#ffd02b', '#fff'] }); ui.rare = n.text ?? ''; }
    fx.hop(el('.rider svg'), 1);
  } else if (n && ['safe', 'blocked'].includes(n.k) && n.n !== was?.n) { fx.burst(el('.note'), { n: 14 }); fx.hop(el('.rider svg'), 1); }
  // Somebody else in my team scored.
  else if (!turned && v.phase === 'play' && (v.q.pts?.[c] ?? 0) > (old.q?.pts?.[c] ?? 0)) fx.hop($('pts'), 1.2);
  // Honks, and people coming in.
  for (const t of v.teams) {
    const o = old?.teams.find((x) => x.c === t.c), e = () => el(`.car[data-c="${t.c}"] svg`);
    if (o && t.h > o.h && t.c !== c) { fx.hop(e(), 1.2); if (v.me?.boss) sfx.horn(ride_(t.c)); }
    if (old && v.phase === 'lobby' && old.phase === 'lobby' && t.who.length > (o?.who.length ?? 0) && !(t.c === c && !old.me)) { fx.hop(e(), 1.3); if (v.me?.boss) sfx.horn(ride_(t.c)); }
  }
  if (v.phase === 'vote' && v.q.told && !old?.q?.told) { fx.jolt(app, 9); const won = v.q.claims.some((x) => x.i === v.q.i && x.ok); if (won) fx.burst(el('.stamp'), { k: 'paper', n: 40, up: 240, colours: ['#fff', '#ffd02b', '#16181c', '#7fd058'] }); }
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
    if (v.kind === 'near' && us?.pts) soon(900, () => fx.burst(el('.true'), { k: us.exact ? 'star' : 'spark', n: 26, power: 1.3 }));
    if (v.kind === 'last' && v.q.fell?.length && !v.q.dead) { fx.jolt(app, 8); soon(120, () => fx.burst(el('.crash'), { k: 'smoke', n: 22, wide: 90, size: 1.8, colours: ['#3b3f46', '#7b828c', '#fff'] })); }
    if (['grab', 'final'].includes(v.kind)) { fx.jolt(app, 6); soon(500, () => { if ((v.q.pts[c] ?? 0) && v.q.pts[c] === Math.max(...Object.values(v.q.pts))) fx.burst(el('.rows .win'), { k: 'paper', n: 46, up: 260, wide: 140, colours: [mineColour, '#fff', '#ffd02b'] }); }); }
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
    if (!['lobby', 'end'].includes(v.phase)) ui.picking = false;
    if (code) { ui.room = code; if (query.get('g') !== code) { query.set('g', code); history.replaceState(null, '', `/?g=${code}`); } }
    ui.lost = false; ui.busy = false;
    view = v;
    if (!v.me) { if (!ui.asked) { ui.asked = true; conn.send({ t: 'join', name: ui.name, seen }); } } else ui.asked = false;
    if (v.me && code && (ui.kept?.room !== code || Date.now() - ui.kept.at > 60e3)) save('in', ui.kept = { room: code, at: Date.now() });
    if (v.phase === 'lobby' || v.phase === 'end') ui.set = -1;
    news(old, v);
    render();
    scene(old, v);
    if (v.me?.note && v.me.note.n !== old?.me?.note?.n) $('said').textContent = app.querySelector('.note')?.textContent ?? '';
    awake();
  },
  error(e) { ui.busy = false; tell(e); if (view && !view.me) { quit('name'); } },
  lost() { if (!ui.lost && view) { ui.lost = true; tell('Reconnecting…', true); } },
  gone(why, again) { if (again !== 'tab') forget(); // Both tabs share the saved game.
    quit('gone'); ui.why = why; ui.again = again; render(); },
};
async function awake() { if (wake || document.visibilityState !== 'visible') return; try { wake = await navigator.wakeLock?.request('screen'); wake?.addEventListener('release', () => { wake = null; }); } catch { /* not allowed */ } }
function quit(to) { conn?.stop(); conn = null; view = null; ui.asked = false; ui.sheet = ''; ui.busy = false; ui.picking = false; ui.packs = choose(load('packs', [])); ui.moved = -1; ui.driving = false; snd.stopBeat(); if (to !== 'name') { ui.code = to === 'gone' ? ui.code : ''; history.replaceState(null, '', '/'); query.delete('g'); } ui.at = to; render(); }

/* ---------- alone ---------- */
async function alone(o) {
  conn?.stop(); view = null; ui.moved = -1;
  ui.solo = o; ui.at = 'wait'; render();
  conn = await local({ key, name: ui.name || 'You', tape: o.dare?.tape, seen, gear: load('gear', 1), packs: o.dare ? [] : ui.packs, on });
  if (!conn) quit('home');
}
function finished(v) {
  const p = v.teams[0].p, s = ui.solo;
  s.record = p > load('best', 0); s.tape = v.q.tape; s.score = p;
  if (s.record) save('best', p);
  // Somebody who got far starts a little higher next time.
  save('gear', Math.max(1, v.q.top - 2));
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
    const blob = await rear.picture({ c: ride_(c), colour: COLOUR[c], ar: line[0], line: line[2], big: t.who.map((w) => w.name).join(' & '), small: num3(t.p), people: t.who.length }, { place: route().n, date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }).catch(() => null);
    toast.classList.remove('on');
    if (!blob) return tell('That didn’t work. Take a screenshot!');
    const file = new File([blob], 'el7a2.png', { type: 'image/png' });
    try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'el7a2.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); tell('Picture saved');
  },
  challenge() { const s = ui.solo; share({ title: 'El7a2!', text: `I got ${s.score} in El7a2! Can you beat me?`, url: `${location.origin}/?v=${LINK}&c=${s.tape}&s=${s.score}${ui.name ? `&n=${encodeURIComponent(ui.name)}` : ''}` }); },
  share() { share({ title: 'El7a2!', text: `Join my El7a2! game. The code is ${ui.room}.`, url: `${location.origin}/?g=${ui.room}` }); },
  qr() { ui.qr = !ui.qr; render(); },
  packs() { if (view) ui.packs = view.packs; ui.picking = true; render(); app.scrollTop = 0; },
  picked() { ui.picking = false; render(); app.scrollTop = 0; },
  every() { pick([]); },
  pack(d) { const i = Number(d.i), a = ui.packs; pick(a.includes(i) ? a.filter((x) => x !== i) : [...a, i]); },
  group(d) { const g = PACKS.map((_, i) => i).filter((i) => PACKS[i].g === Number(d.group)), a = ui.packs; pick(a.length && g.every((i) => a.includes(i)) ? a.filter((i) => !g.includes(i)) : [...a, ...g]); },
  menu() { ui.sheet = 'menu'; render(); },
  shut() { ui.sheet = ''; render(); if (view?.phase === 'play') (num.hidden ? text : num).focus({ preventScroll: true }); },
  mute() { snd.setMuted(!snd.isMuted()); ui.sheet = ''; render(); },
  pause() { conn.send({ t: 'pause' }); ui.sheet = ''; render(); },
  leave() { conn?.send({ t: 'leave' }); forget(); quit('home'); },
  sit(d) { conn.send({ t: 'sit', c: Number(d.c) }); },
  mode() { conn.send({ t: 'mode', mode: view.mode === 'pairs' ? 'each' : 'pairs' }); },
  mix() { conn.send({ t: 'mix' }); },
  start() { ui.moved = -1; ui.picking = false; conn.send({ t: 'start', seen }); },
  lobby() { ui.sheet = ''; conn.send({ t: 'lobby' }); },
  // This tap also opens the keyboard: phones only allow that from a tap.
  ready() {
    ui.set = view.r;
    if (view.kind === 'vs') { document.activeElement?.blur?.(); conn.send({ t: 'ready' }); return; }
    bar.hidden = false; bar.classList.add('ghost'); const b = view.kind === 'near' ? num : text; b.hidden = false; (b === num ? text : num).hidden = true; b.focus({ preventScroll: true }); conn.send({ t: 'ready' });
  },
  side(d, b) { snd.buzz(30); fx.hop(b, 0.6); fx.burst(b, { n: 8, power: 0.6 }); conn.send({ t: 'say', text: String(d.i), at: `${view.r}.${view.q.i}` }); },
  honk(d, b) { const c = mine(); sfx.horn(ride_(c)); snd.buzz(40); fx.hop(b.querySelector('svg'), 1.2); if (view.phase !== 'play') conn.send({ t: 'honk' }); },
  beep(d, b) { sfx.horn(Number(d.c)); snd.buzz(40); fx.hop(b.querySelector('svg'), 1.5); fx.burst(b, { k: 'smoke', n: 6, colours: ['#fff'], size: 1.6, power: 0.4 }); },
  claim(d) { conn.send({ t: 'claim', text: d.text }); },
  vote(d) { conn.send({ t: 'vote', i: Number(d.i), ok: !!d.ok }); },
  kick(d) { conn.send({ t: 'kick', id: Number(d.id) }); },
  rob(d) { conn.send({ t: 'rob', c: Number(d.c) }); },
  next() { conn.send({ t: 'next' }); },
  skip() { conn.send({ t: 'skip' }); },
};
/** The host's choice goes to the room. Playing alone, it is kept for next time. */
function pick(a) { ui.packs = choose(a); if (view) conn.send({ t: 'packs', packs: ui.packs }); else save('packs', ui.packs); render(); }
function focus(id) { const e = $(id); e?.focus({ preventScroll: true }); e?.select?.(); }
document.addEventListener('click', (e) => {
  snd.unlock();
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled || (b.classList.contains('sheet') && e.target !== b)) return;
  if (!['honk', 'beep'].includes(b.dataset.act)) sfx.tap();
  acts[b.dataset.act]?.(b.dataset, b);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target.id === 'name' || e.target.id === 'code')) { e.preventDefault(); snd.unlock(); acts[e.target.id === 'name' ? 'enter' : 'code'](); } if (e.key === 'Escape') { if (ui.sheet) acts.shut(); else if (ui.picking) acts.picked(); } });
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
