/** The phone in your hand: draws whatever the rules say this phone may see. */
import { T, mergeSeen } from '/engine.js';
import { faceSVG } from '/faces.js';
import * as snd from '/sound.js';
import * as tape from '/tape.js';
import { esc, morph } from '/dom.js';
import { connect, local, savedLocal } from '/net.js';
import qrcode from '/qrcode.mjs';

/* ----------------------------------------------------------------- state */

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const mem = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem(`lla:${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`lla:${k}`, JSON.stringify(v)); } catch { /* private mode */ } },
};
const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => (b % 36).toString(36)).join('');
const randomFace = () => Math.floor(Math.random() * 90000) + 1;
const key = mem.get('key') || randomKey();
mem.set('key', key);

const me = mem.get('me', { name: '', face: randomFace() });
let line = null; // the live room, or the one-phone game
let one = false; // one-phone game
let code = null;
let view = null;
let skew = 0;
let lostAt = 0;
/** Things only this phone cares about. */
const ui = { page: 'home', sheet: null, code: '', name: me.name, face: me.face, adding: '', held: {}, holding: false, card: '', ballot: 0, argued: '', clip: null, slow: true, busy: false };

const now = () => Date.now() + skew;
const P = (id) => view.players.find((p) => p.id === id) || { id, name: 'Someone', face: 1, crew: null };
const NAMES = { blue: 'Blue', yellow: 'Yellow', pink: 'Pink', green: 'Green' };
const crewName = (c) => `${NAMES[c]} crew`;
const possessive = (n) => `${esc(n)}’s`;
/** Scene text, with proper apostrophes. */
const say = (t) => esc(t.replaceAll("'", '’'));
const listOf = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
const turnKey = () => `${view.no}${view.turn?.practice ? 'w' : ''}`;
const isMe = (id) => view.me.ids.includes(id);
const onStage = () => view.turn.cast.some(isMe);
/** On stage with a phone to itself, so that phone can be held up. */
const holdsCard = () => !view.solitary && view.turn.cast.filter(isMe).length === 1;

let toastTimer = 0;
function toast(t) {
  toastEl.textContent = t;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 3200);
}

/* ----------------------------------------------------------------- beats */

/** Where we are inside a timed phase. Every phone works this out by itself. */
function beat() {
  if (!view) return ['', 0];
  const gone = now() - view.from;
  const left = view.until === null ? Infinity : view.until - now();
  switch (view.phase) {
    case 'count': { const n = Math.max(1, Math.ceil(left / 1150)); return [n > 3 ? 'ready' : String(n), n]; }
    case 'act': return gone < T.blind ? ['blind', 0] : ['twist', 0];
    case 'close': {
      if (gone < T.closeIn) return ['in', -1];
      const i = Math.min(view.turn.order.length - 1, Math.floor((gone - T.closeIn) / T.close));
      return [`f${i}`, i];
    }
    case 'pick': return [left < 10000 ? 'last' : 'go', 0];
    default: return ['', 0];
  }
}

/* ---------------------------------------------------------------- pieces */

const face = (seed, expr = 'calm') => `<div class="fw" data-keep="${seed}:${expr}">${faceSVG(seed, expr)}</div>`;
const crewClass = (c) => `c-${c || 'solo'}`;
const tile = (p, { expr = 'calm', tag = 'div', attrs = '', extra = '', cls = '' } = {}) =>
  `<${tag} class="tile ${crewClass(p.crew)} ${cls}" data-k="${p.id}" ${attrs}>${face(p.face, expr)}<span class="nm">${esc(p.name)}</span>${extra}</${tag}>`;
const btn = (label, act, { cls = '', data = '', off = false } = {}) => `<button class="btn ${cls}" data-a="${act}" ${data} ${off ? 'disabled' : ''}>${label}</button>`;
const link = (label, act, data = '') => `<button class="link" data-a="${act}" ${data}>${label}</button>`;
const ICON = {
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l6-5v16l-6-5H3z" fill="currentColor"/><path d="M16 8q3 4 0 8M19 5q5 7 0 14" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l6-5v16l-6-5H3z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.4l18-.8v3l-18 .6zM3 10.6l18 .4v3l-18-.3zM3 16.6l18-.6v3l-18 .4z" fill="currentColor"/></svg>',
  film: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6l14-.6V18.6L2 18zM17.4 10L22 6.6v10.8L17.4 14z" fill="currentColor"/></svg>',
};
const ico = (name, act, label) => `<button class="ico" data-a="${act}" aria-label="${label}">${ICON[name]}</button>`;

function bar() {
  const warm = view.turn?.practice ? 'Warm-up, no points' : view.no > 0 && view.phase !== 'lobby' ? `Scene ${view.no}` : code ? '' : 'One phone';
  return `<header class="bar"><span class="fix">${warm || (code ? `Code ${code}` : '')}</span><span class="tools">${ico(snd.isMuted() ? 'mute' : 'sound', 'mute', snd.isMuted() ? 'Turn sound on' : 'Turn sound off')}${ico('menu', 'menu', 'Menu')}</span></header>`;
}
/** First to the target, as cut-out squares you fill in. */
function scores(gained = []) {
  const goal = view.set.goal;
  if (view.solo) {
    const best = [...view.players].sort((a, b) => b.score - a.score);
    return `<ul class="scores solo">${best.map((p) => `<li data-k="${p.id}"><span class="mini">${face(p.face)}</span><b>${esc(p.name)}</b>${pips(p.score, goal, gained.includes(p.id))}</li>`).join('')}</ul>`;
  }
  return `<ul class="scores">${view.crews.map((c) => `<li class="${crewClass(c.id)}" data-k="${c.id}"><b>${NAMES[c.id]}</b>${pips(c.score, goal, gained.includes(c.id))}</li>`).join('')}</ul>`;
}
const pips = (n, goal, fresh) =>
  `<span class="pips" aria-label="${n} of ${goal}">${Array.from({ length: Math.max(goal, n) }, (_, i) => `<i class="${i < n ? 'on' : ''}${fresh && i === n - 1 ? ' new' : ''}"></i>`).join('')}</span>`;

/** The slate. Shut until a thumb holds it, so the person beside you sees nothing. */
const slate = (open, text, shut) => `<div class="slate ${open ? 'open' : ''}"><div class="stick"></div><div class="board">${open ? `<p class="scene ${sized(text)}">${say(text)}</p>` : `<p class="shut">${shut}</p>`}</div></div>`;
const sized = (t) => (t.length < 30 ? 'xl' : t.length < 52 ? 'l' : 'm');

const screen = (field, body, cls = '') => {
  document.body.dataset.field = field;
  return `<section class="screen ${cls}" data-k="s">${body}</section>`;
};

/* ------------------------------------------------------- before the game */

const HOME_FACES = [[12, 'calm'], [57, 'calm'], [203, 'shifty'], [88, 'calm'], [151, 'calm']];
function home() {
  return screen('red', `
    <h1 class="title"><span>Lights,</span><span>Liar,</span><span>Action!</span></h1>
    <div class="lineup" aria-hidden="true">${HOME_FACES.map(([f, e], i) => `<div class="stand s${i}">${face(f, e)}</div>`).join('')}</div>
    <p class="big lead">Everyone on stage gets the same thing to act. But one phone is lying, and its owner has no idea. Find it.</p>
    <div class="end stack">
      ${savedLocal() ? btn('Carry on your last game', 'resume', { cls: 'light' }) : ''}
      ${btn('Start a game', 'new')}
      ${btn('Join a game', 'joinpage', { cls: 'light' })}
      <div class="center">${link('Only one phone between you? Pass it around', 'one')}</div>
    </div>`, 'home');
}
function joinPage() {
  return screen('ink', `
    <div class="grow"><h2>What’s the code?</h2>
    <input id="code" data-i="code" value="${esc(ui.code)}" maxlength="4" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="ABCD" aria-label="Four letter code">
    <p>It’s on the phone of whoever started the game. You can also point your camera at their QR code.</p></div>
    <div class="end stack">${btn('Next', 'gojoin', { off: ui.code.length !== 4 })}<div class="center">${link('Back', 'home')}</div></div>`);
}
function whoPage(joining) {
  return screen('yellow', `
    <div class="grow center who">
      <button class="bigface" data-a="face" aria-label="Change your face">${face(ui.face, 'grin')}</button>
      ${link('Give me another face', 'face')}
      <input id="name" data-i="name" value="${esc(ui.name)}" maxlength="12" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="Your name" aria-label="Your name">
    </div>
    <div class="end stack">${btn(joining ? `Join ${esc(joining)}` : 'Start a game', 'enter', { off: !ui.name.trim() || ui.busy })}${view ? '' : `<div class="center">${link('Back', 'home')}</div>`}</div>`);
}

let qrFor = '';
let qrSvg = '';
function qr() {
  if (qrFor !== code) {
    const q = qrcode(0, 'M');
    q.addData(`${location.origin}/?r=${code}`);
    q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    qrSvg = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR code to join" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#1b1411"/></svg>`;
    qrFor = code;
  }
  return `<div class="qr" data-keep="${code}">${qrSvg}</div>`;
}

function lobby() {
  const n = view.players.length;
  const host = view.me.host;
  const groups = view.solo
    ? `<div class="crewbox c-solo"><h3>${n < 4 ? 'Who’s in' : 'Everyone for themselves'}</h3><div class="tiles">${view.players.map((p) => lobbyTile(p)).join('')}${one ? addTile() : ''}</div></div>`
    : view.crews.map((c) => {
      const list = view.players.filter((p) => p.crew === c.id);
      return `<div class="crewbox ${crewClass(c.id)}" data-k="${c.id}"><h3>${crewName(c.id)}</h3><div class="tiles">${list.map((p) => lobbyTile(p)).join('')}</div></div>`;
    }).join('') + (one ? `<div class="center">${link('Add another name', 'add')}</div>` : '');
  const top = one
    ? `<h2>Who’s playing?</h2>`
    : `<button class="invite" data-a="share"><span>${qr()}</span><span class="codebox"><small>Scan it, or type this code</small><strong>${code}</strong><small>${esc(location.host)}</small></span></button>`;
  const need = Math.max(0, 4 - n);
  return screen(one ? 'ink' : 'ink', `
    ${bar()}
    ${top}
    ${view.note ? `<p class="note">${esc(view.note)}</p>` : ''}
    <div class="crews n${view.solo ? 1 : view.crews.length}">${groups}</div>
    <div class="end stack">
      ${host ? `${btn(need ? `${need} more ${need === 1 ? 'person' : 'people'} to go` : 'Start the game', 'start', { cls: need ? 'light' : 'red', off: need > 0 })}
        <div class="spread">${link('Settings', 'settings')}${one ? link('How to play', 'rules') : link('Someone has no phone?', 'add')}</div>`
      : `<p class="big center wait">${need ? `Waiting for ${need} more` : 'Waiting for the host to start'}</p><div class="spread">${link('How to play', 'rules')}${link('Someone has no phone?', 'add')}</div>`}
    </div>`, 'lobby');
}
const lobbyTile = (p) => {
  const can = isMe(p.id) || view.me.host;
  return tile(p, { tag: can ? 'button' : 'div', expr: 'grin', cls: `${p.on ? '' : 'off'} ${isMe(p.id) && !one ? 'mine' : ''}`, attrs: can ? `data-a="person" data-id="${p.id}"` : '' });
};
const addTile = () => `<button class="tile plus" data-a="add" data-k="add" aria-label="Add a player"><span class="cross">+</span><span class="nm">Add</span></button>`;

/* ------------------------------------------------------------- one scene */

function stageTitle() {
  if (view.solo) return 'Everybody’s on';
  return `${crewName(view.turn.crew)}, you’re on`;
}
const castRow = (expr = 'calm', done = [], thin = false) => `<div class="cast ${thin ? 'thin' : ''} n${view.turn.cast.length}">${view.turn.cast.map((id) => tile(P(id), { expr: done.includes(id) ? 'grin' : expr, cls: done.includes(id) ? 'done' : '' })).join('')}</div>`;

function readScreen() {
  const t = view.turn;
  const field = t.crew || 'yellow';
  const next = t.mine.find((m) => !t.got.includes(m.id));
  if (next) {
    const p = P(next.id);
    const shared = view.solitary || t.mine.length > 1;
    const seenIt = ui.held[`${turnKey()}:${next.id}:${next.text}`];
    const first = t.got.length === 0 && view.no <= 1;
    return screen(field, `
      ${bar()}
      <div class="reader">${shared ? `<div class="hand"><span class="mini">${face(p.face)}</span><h2>${ui.holding || seenIt ? `${esc(p.name)}, act this` : `Pass me to ${esc(p.name)}`}</h2></div>` : `<h2>${stageTitle()}</h2>`}</div>
      <button class="holder" data-hold="${next.id}" data-k="h${next.id}" aria-label="Hold to see what to act">${slate(ui.holding, next.text, seenIt ? 'Hold to look again' : 'Hold here to see what to act')}</button>
      <p class="tip center">${ui.holding ? 'Don’t let anyone see. Let go to hide it.' : seenIt ? 'Never say it out loud. Not even to your crew.' : first ? 'You all get the same thing. One phone is lying, and it could be yours.' : 'It could be your phone that’s lying.'}</p>
      <div class="end">${btn('Got it', 'got', { data: `data-id="${next.id}"`, off: !seenIt || ui.holding })}</div>`, 'reading');
  }
  const waiting = t.cast.filter((id) => !t.got.includes(id)).map((id) => esc(P(id).name));
  const stuck = now() - view.from > T.stuck;
  return screen(field, `
    ${bar()}
    <h2>${onStage() ? 'Nobody knows whose phone is lying' : view.solo ? 'Everybody’s reading' : `${crewName(t.crew)} are on stage`}</h2>
    ${castRow('shifty', t.got)}
    <p class="big">Still reading: ${listOf(waiting)}</p>
    ${onStage() ? '' : watcherJob()}
    ${view.me.host ? `<div class="end center">${stuck ? link(`Carry on without ${listOf(waiting)}`, 'drop') : ''}${link('Deal a different scene', 'redeal')}</div>` : ''}`);
}

function watcherJob() {
  const filming = view.cam === 'me';
  return `<div class="paper job"><h3>${view.solo ? 'You’re watching' : 'Your job'}</h3><p>Watch every one of them. Halfway through, your phone tells you what to shout.</p></div>
    ${tape.canFilm() && !view.solo ? (filming ? '<p class="filmnote">This phone is filming. Prop it up or hold it steady.</p>' : view.cam ? `<p class="filmnote">${esc(view.cam)} is filming for the replay.</p>` : btn(`<span class="inico">${ICON.film}</span>Film it for the replay`, 'film', { cls: 'light slim' })) : ''}`;
}

function placesScreen() {
  const t = view.turn;
  const field = t.crew || 'yellow';
  const others = view.solo ? [] : view.crews.filter((c) => c.id !== t.crew).map((c) => NAMES[c.id]);
  const clapper = `<button class="clapper" data-a="action" aria-label="Action"><span class="stick"></span><span class="board"><span class="show">Action!</span></span></button>`;
  if (view.solitary) {
    return screen(field, `${bar()}
      <h2>${view.solo ? 'Put me where everyone can see me' : `Now give me to ${listOf(others)}`}</h2>
      ${castRow('shifty', [], true)}
      <p class="big">${view.solo ? 'Everybody acts at once. When you’re all ready, shut your eyes and somebody taps Action.' : `${crewName(t.crew)}: line up facing them, feet still. When they’re ready, tap Action.`}</p>
      ${tape.canFilm() && !view.solo ? (view.cam === 'me' ? '<p class="filmnote">Filming is on. Hold me steady.</p>' : btn(`<span class="inico">${ICON.film}</span>Film it for the replay`, 'film', { cls: 'light slim' })) : ''}
      <div class="end">${clapper}</div>`);
  }
  if (view.solo) {
    return screen(field, `${bar()}
      <h2>Phones down, screens up</h2>${castRow('shifty', [], true)}
      <p class="big">Everybody acts at once, no words, feet still. Somebody tap Action.</p>
      <div class="end">${clapper}</div>`);
  }
  if (onStage()) {
    return screen(field, `${bar()}<div class="grow"><h1>Line up</h1><p class="big">Shoulder to shoulder, facing the other crew${others.length > 1 ? 's' : ''}. Put your phone in your pocket. No words, and go big.</p><p class="big">They tap Action when they’re ready.</p></div>`);
  }
  return screen(field, `${bar()}
    <h2>Are they lined up?</h2>${castRow('shifty', [], true)}
    ${watcherJob()}
    <div class="end">${clapper}</div>`);
}

const lens = () => (view.cam === 'me' && tape.isFilming() ? `<video class="lens" data-lens="1" data-keep="lens" data-k="lens" muted playsinline autoplay></video>` : '');

function countScreen() {
  const [b] = beat();
  return screen('ink', `${lens()}<div class="grow center over"><p class="show mid">${b === 'ready' ? 'Phones down' : 'Eyes shut'}</p>${b === 'ready' ? '' : `<p class="show num pop" data-k="n${b}">${b}</p>`}</div>`, 'full');
}
function actScreen() {
  const [b] = beat();
  const t = view.turn;
  const field = t.crew || 'yellow';
  const audience = !onStage() || view.solitary;
  if (b === 'blind') {
    return screen(field, `${lens()}<div class="grow center over"><p class="show huge" data-k="b1">${onStage() && !view.solitary ? 'Eyes shut, act!' : 'Action!'}</p><p class="big chip">${audience && !view.solo ? 'Get ready to shout' : 'Eyes stay shut'}</p></div>${timer()}`, 'full');
  }
  return screen(field, `${lens()}<div class="grow center over"><p class="big chip">${audience ? 'Shout it' : 'Eyes open'}</p><p class="show huge pop" data-k="b2">${say(t.twist)}</p><p class="big chip">Keep going!</p></div>${timer()}`, 'full');
}
const timer = () => `<div class="timer" data-k="t${view.phase}${view.from}"><i style="animation-duration:${view.until - view.from}ms;animation-delay:${view.from - now()}ms"></i></div>`;

function closeScreen() {
  const [b, i] = beat();
  const t = view.turn;
  const field = t.crew || 'yellow';
  if (b === 'in') return screen(field, `${lens()}<div class="grow center over"><p class="show huge pop">Close-ups!</p><p class="big chip">One at a time. Same thing again.</p></div>`, 'full');
  const p = P(t.order[i]);
  const mineNow = isMe(p.id) && !view.solitary;
  return screen(field, `${lens()}
    <div class="grow center over closeup" data-k="c${i}"><div class="spot">${face(p.face, 'shifty')}</div><p class="show huge">${mineNow ? 'You!' : esc(p.name)}</p></div>
    <div class="dots">${t.order.map((_, k) => `<i class="${k < i ? 'past' : k === i ? 'here' : ''}"></i>`).join('')}</div>`, 'full');
}

/* ------------------------------------------------------- argue and point */

function player() {
  const reel = tape.reelFor(turnKey());
  if (!reel) return '';
  const pick = ui.clip && (ui.clip === 'all' ? reel.all : reel.faces[ui.clip]) ? ui.clip : reel.all ? 'all' : Object.keys(reel.faces)[0];
  const clip = pick === 'all' ? reel.all : reel.faces[pick];
  return `<div class="tape" data-k="tape"><video data-clip="${pick}" src="${clip.url}" data-k="${clip.url}" muted playsinline loop autoplay></video>
    <div class="cuts"><button class="cutb ${pick === 'all' ? 'on' : ''}" data-a="clip" data-c="all">Everyone</button>${view.turn.cast.filter((id) => reel.faces[id]).map((id) => `<button class="cutb ${pick === id ? 'on' : ''}" data-a="clip" data-c="${id}">${esc(P(id).name)}</button>`).join('')}<button class="cutb speed" data-a="slow">${ui.slow ? 'Full speed' : 'Slow motion'}</button></div></div>`;
}

function pickScreen() {
  const t = view.turn;
  const tk = turnKey();
  if (view.solitary && ui.argued !== tk) {
    return screen('ink', `${bar()}
      <div class="grow"><h1>Whose phone lied?</h1>
      ${player() || castRow('shifty', [], true)}
      <p class="big">Argue it out. Blame anyone. Just never say what you were acting.</p></div>
      <div class="end stack">${ui.point ? `<p class="show huge center pop" data-k="pt${ui.point}">${ui.point}</p>` : btn('Everyone point on three', 'point', { cls: 'red' })}</div>`);
  }
  const open = t.ballots.findIndex((b) => !b.pick);
  const at = t.ballots.length > 1 ? (open === -1 ? t.ballots.length - 1 : open) : 0;
  const b = t.ballots[at];
  if (!b) return screen('ink', `${bar()}<h2>Whose phone lied?</h2>${pickClock()}${castRow('shifty')}<p class="big">You’re in from the next scene.</p>`);
  const who = view.solitary || t.ballots.length > 1
    ? `<h2>${b.crew ? `Who did ${NAMES[b.crew]} point at?` : `Who did ${esc(P(b.who[0]).name)} point at?`}</h2>`
    : '<h2>Whose phone lied?</h2>';
  return screen('ink', `${bar()}
    ${who}
    ${view.solitary ? '' : pickClock()}
    ${view.solitary ? '' : player()}
    <div class="cast pickable n${t.cast.length}">${t.cast.map((id) => tile(P(id), { tag: 'button', expr: b.pick === id ? 'shock' : 'shifty', cls: b.pick === id ? 'chosen' : b.pick ? 'pale' : '', attrs: `data-a="vote" data-b="${esc(b.b)}" data-id="${id}" aria-pressed="${b.pick === id}"`, extra: b.pick === id ? '<span class="stamp">Lied</span>' : '' })).join('')}</div>
    <p class="big">${view.solitary ? (view.solo ? 'No changing your mind now.' : 'Tap the face with the most fingers on it.') : b.pick ? 'You can still change your mind.' : onStage() ? 'Yours counts too. Blame anyone you like, but never say what you were acting.' : 'Question them! Then everyone in your crew taps a face.'}</p>`);
}
const pickClock = () => `<div class="clock">${view.until ? timer() : ''}${view.turn.voters > 1 ? `<span>${view.turn.voted} of ${view.turn.voters}</span>` : ''}</div>`;

function upScreen() {
  const t = view.turn;
  if (holdsCard()) {
    return screen('ink', `<div class="grow center"><p class="show huge">Phones up!</p><p class="big">Turn your screen to the others and hold it high.</p><div class="drum" aria-hidden="true"><i></i><i></i><i></i></div></div>`, 'full');
  }
  if (view.solitary || view.solo) return screen('ink', `<div class="grow center"><p class="show mid">The phone that lied belongs to</p><div class="spinner" data-spin="1" data-keep="spin${turnKey()}"></div></div>`, 'full');
  return screen('ink', `<div class="grow center"><p class="show huge">Look at their phones!</p>${castRow('shock')}</div>`, 'full');
}

/* ---------------------------------------------------------------- reveal */

function revealScreen() {
  const t = view.turn;
  const o = t.out;
  const odd = P(o.odd);
  if (holdsCard() && ui.card !== turnKey()) {
    const lied = isMe(o.odd);
    const text = lied ? t.b : t.a;
    return screen(lied ? 'red' : 'white', `<button class="flip ${lied ? 'lied' : ''}" data-a="board"><span class="big">${lied ? 'This phone lied' : 'My phone said'}</span><span class="show ${sized(text)}">${say(text)}</span>${lied ? '<svg class="cross2" viewBox="0 0 100 100" aria-hidden="true"><path d="M8 20L20 7l30 31L80 6l13 13-30 31 31 30-13 14-31-31-30 31L6 81l31-31z" fill="currentColor"/></svg>' : ''}<span class="tapme">Hold it up. Tap when everyone’s seen it.</span></button>`, 'full');
  }
  const rows = o.results.map((r) => {
    const name = view.solo ? esc(P(r.id).name) : NAMES[r.id];
    const cls = view.solo ? 'c-solo' : crewClass(r.id);
    const said = r.pick ? `said ${esc(P(r.pick).name)}` : 'never picked';
    const won = r.right && !o.missed;
    return `<li class="${cls} ${won ? 'won' : ''}"><b>${name}</b><span>${said}</span><em>${t.practice ? (r.right ? 'Right' : 'Wrong') : won ? '+1' : '0'}</em></li>`;
  }).join('');
  const waitNext = !view.me.host && now() - view.from < T.anyoneNext;
  const nobody = o.missed && o.found > 0 ? 'Most of the table was fooled, so nobody scores.' : o.found === 0 ? `Nobody suspected ${esc(odd.name)} at all.` : '';
  return screen('red', `${bar()}
    <div class="caught" data-k="caught"><div class="spot">${face(odd.face, o.knew ? 'smug' : 'shock')}</div><h1>${possessive(odd.name)} phone lied!</h1></div>
    <div class="paper two"><p><small>Everyone else was</small><strong class="show">${say(t.a)}</strong></p><p class="lie"><small>${esc(odd.name)} was</small><strong class="show">${say(t.b)}</strong></p>${t.tell ? `<p class="tell">The giveaway: ${say(t.tell)}.</p>` : ''}</div>
    <p class="big">${o.knew ? `${esc(odd.name)} knew.` : `${esc(odd.name)} had no idea.`} ${nobody}</p>
    <ul class="results">${rows}</ul>
    ${t.practice ? '' : scores(o.results.filter((r) => r.right && !o.missed).map((r) => r.id))}
    <p class="encore"><b>Encore!</b> ${esc(odd.name)}, do it one more time now that everyone knows.</p>
    ${player()}
    <div class="end stack">${waitNext ? '<p class="center tally">The host moves it on</p>' : btn(t.last ? 'See who won' : t.practice ? 'Now for real' : 'Next scene', 'next')}</div>`, 'reveal');
}

function endScreen() {
  const e = view.end;
  const champs = e.winner ? (view.solo ? [P(e.winner)] : view.players.filter((p) => p.crew === e.winner)) : [];
  const title = !e.winner ? 'It’s a draw!' : view.solo ? `${esc(P(e.winner).name)} wins!` : `${NAMES[e.winner]} crew wins!`;
  const reels = tape.clips.filter((c) => c.all);
  return screen(e.winner && !view.solo ? e.winner : 'yellow', `${bar()}
    <h1 class="pop" data-k="w">${title}</h1>
    ${champs.length ? `<div class="cast n${Math.min(6, champs.length)}">${champs.map((p) => tile(p, { expr: 'grin' })).join('')}</div>` : ''}
    <div class="paper">${scores()}</div>
    ${e.awards.length ? `<ul class="awards">${e.awards.map((a) => `<li class="${crewClass(P(a.id).crew)}"><span class="mini">${face(P(a.id).face, 'smug')}</span><span><b>${a.title}: ${esc(P(a.id).name)}</b><small>${esc(a.why)}</small></span></li>`).join('')}</ul>` : ''}
    ${reels.length ? `<div class="reels"><h3>Tonight’s tape</h3><p class="small">Only on this phone. It’s gone when you close this page.</p>${reels.map((r) => `<div class="reel" data-k="${r.all.url}"><video src="${r.all.url}" data-reel="1" muted playsinline loop preload="metadata" data-a="playreel"></video><button class="btn light slim" data-a="sharereel" data-r="${esc(r.id)}">Save or send</button></div>`).join('')}</div>` : ''}
    <div class="end stack">${view.me.host ? btn('Play again', 'again') : '<p class="center tally">The host can start another</p>'}</div>`, 'reveal');
}

/* ---------------------------------------------------------------- sheets */

const RULES = `<ol class="rules">
  <li>One crew goes on stage. Their phones all show the same thing to act. Except one phone, which is lying. Nobody is told whose.</li>
  <li>Eyes shut, act it out, no words. After five seconds the others shout a twist: open your eyes and keep going. Then a close-up of each person.</li>
  <li>Argue. Then every crew picks whose phone lied, the crew on stage too. Blame anyone, but never say what you were acting.</li>
  <li>Phones up! Every crew that got it right gets a point.</li></ol>
  <p>With 4 or 5 people there are no crews: everyone acts and everyone picks. If most of the table is fooled, nobody scores.</p>`;

function sheet() {
  if (!ui.sheet) return '';
  const { kind, id } = ui.sheet;
  let body = '';
  if (kind === 'rules') body = `<h2>How to play</h2>${RULES}`;
  if (kind === 'add') {
    body = `<h2>${one ? 'Who’s next?' : 'Add someone to this phone'}</h2>${one ? '' : '<p>They read their scenes here, and this phone answers for you both.</p>'}
      <div class="addrow"><button class="mini" data-a="addface" aria-label="Change face">${face(ui.addFace, 'grin')}</button><input id="adding" data-i="adding" value="${esc(ui.adding)}" maxlength="12" autocomplete="off" autocorrect="off" enterkeyhint="done" placeholder="Name" aria-label="Name"></div>
      ${btn('Add them', 'addgo', { off: !ui.adding.trim() })}${one ? `<p class="small center">${view.players.length ? listOf(view.players.map((p) => esc(p.name))) : 'You need at least four'}</p>` : ''}`;
  }
  if (kind === 'person') {
    const p = view.players.find((x) => x.id === id);
    if (!p) return '';
    body = `<div class="center"><button class="bigface sm" data-a="reface" data-id="${id}" aria-label="Change face">${face(p.face, 'grin')}</button><h2>${esc(p.name)}</h2>${link('Another face', 'reface', `data-id="${id}"`)}</div>
      ${view.solo ? '' : `<div class="swap">${view.crews.map((c) => `<button class="btn slim crew ${crewClass(c.id)}" data-a="crew" data-id="${id}" data-c="${c.id}" ${p.crew === c.id ? 'disabled' : ''}>${NAMES[c.id]}</button>`).join('')}</div>`}
      <div class="center">${link(isMe(id) && !one ? 'Leave the game' : `Remove ${esc(p.name)}`, 'leave', `data-id="${id}"`)}</div>`;
  }
  if (kind === 'settings') {
    const s = view.set;
    const seg = (label, name, opts, cur) => `<fieldset><legend>${label}</legend><div class="seg">${opts.map(([v, l]) => `<button data-a="set" data-n="${name}" data-v="${esc(JSON.stringify(v))}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div></fieldset>`;
    const n = view.players.length;
    body = `<h2>Settings</h2>
      ${seg('Where are you?', 'seat', [[true, 'Sitting down'], [false, 'Room to move']], s.seat)}
      ${seg('First to', 'goal', [[3, '3 points'], [5, '5 points'], [8, '8 points']], s.goal)}
      ${seg('Crews', 'crews', [[0, 'Automatic'], [1, 'None'], ...[2, 3, 4].filter((c) => n >= c * 3).map((c) => [c, String(c)])], s.crews)}
      ${seg('Impressions of each other', 'like', [[true, 'On'], [false, 'Off']], s.like)}
      ${seg('Cairo scenes', 'cairo', [[true, 'On'], [false, 'Off']], s.cairo)}
      ${seg('Warm-up scene first', 'warm', [[true, 'On'], [false, 'Off']], s.warm)}
      ${view.solo ? '' : btn('Shuffle the crews', 'shuffle', { cls: 'slim' })}`;
  }
  if (kind === 'menu') {
    body = `${code ? `<div class="invite small">${qr()}<span class="codebox"><small>Late friends can still join</small><strong>${code}</strong></span></div>` : ''}
      ${btn('How to play', 'rules', { cls: 'slim' })}
      ${view.cam === 'me' ? btn('Stop filming', 'unfilm', { cls: 'slim' }) : ''}
      ${view.phase !== 'lobby' && !one ? btn('Someone has no phone?', 'add', { cls: 'slim' }) : ''}
      ${view.me.host && !['lobby', 'end'].includes(view.phase) ? btn('End the game now', 'stop', { cls: 'slim' }) : ''}
      <div class="center">${link(one ? 'Close this game' : 'Leave this game', 'quit')}</div>`;
  }
  return `<div class="veil" data-a="close" data-k="veil"></div><div class="sheet" role="dialog" aria-modal="true" data-k="sheet-${kind}">${body}<div class="center">${link('Close', 'close')}</div></div>`;
}

/* ------------------------------------------------------------------ draw */

const PHASES = { lobby, read: readScreen, places: placesScreen, count: countScreen, act: actScreen, close: closeScreen, pick: pickScreen, up: upScreen, reveal: revealScreen, end: endScreen };

function draw() {
  let html;
  if (!line) html = ui.page === 'join' ? joinPage() : ui.page === 'who' ? whoPage(ui.code) : home();
  else if (!view) html = screen('ink', '<div class="grow center"><p class="show mid">Setting up</p></div>');
  else if (!view.me.ids.length && !one) html = whoPage(code);
  else html = PHASES[view.phase]();
  if (lostAt && Date.now() - lostAt > 1500) html += '<div class="lost" role="status" data-k="lost">Reconnecting</div>';
  morph(app, html + (view ? sheet() : ''));
  for (const v of app.querySelectorAll('[data-lens]')) tape.attach(v);
  for (const v of app.querySelectorAll('[data-clip]')) {
    const rate = ui.slow ? 0.4 : 1;
    if (v.playbackRate !== rate) { v.defaultPlaybackRate = rate; v.playbackRate = rate; }
    if (v.paused) v.play().catch(() => {});
  }
}

/* ------------------------------------------------------ sound and timing */

/** The host's phone is the loud one, so twenty phones don't talk over each other. */
const loud = () => view.solitary || view.me.host;
let lastBeat = '';
let lastSecond = 0;

function cue(b, i) {
  const t = view.turn;
  const mineHere = t && onStage();
  switch (`${view.phase}:${b.replace(/^f\d+$/, 'f')}`) {
    case 'read:':
      snd.stopMusic();
      snd.sfx.tap();
      if (mineHere && !view.solitary) snd.buzz([60, 60, 60]);
      if (loud() && !view.solitary) snd.say(view.solo ? 'Everybody, read your phone.' : `${NAMES[t.crew]} crew, you're on!`);
      break;
    case 'places:': if (loud() && !view.solo) snd.say('Line up!'); break;
    case 'count:ready': if (loud()) snd.say('Phones down!'); break;
    case 'count:3': if (loud()) snd.say('Eyes shut!'); snd.sfx.beep(); break;
    case 'count:2': case 'count:1': snd.sfx.beep(); break;
    case 'act:blind':
      snd.sfx.clap();
      snd.buzz(80);
      if (loud()) { snd.say('Action!'); snd.startChase(T.blind + T.twist + T.closeIn + t.cast.length * T.close); }
      if (view.cam === 'me') tape.roll(turnKey(), null, draw);
      break;
    case 'act:twist':
      snd.buzz([90, 50, 90]);
      if (loud()) snd.say(`Eyes open! ${t.twist}`, { rate: 1.1 });
      break;
    case 'close:in': if (loud()) snd.say('Close-ups!'); break;
    case 'close:f':
      if (isMe(t.order[i])) snd.buzz(120);
      if (loud()) snd.say(P(t.order[i]).name);
      if (view.cam === 'me') tape.roll(turnKey(), t.order[i], draw);
      break;
    case 'pick:go':
      tape.stop();
      ui.clip = null;
      snd.stopMusic();
      snd.buzz([200]);
      if (loud()) { snd.sfx.cut(); snd.say('Cut! Whose phone lied?'); }
      break;
    case 'up:':
      snd.buzz([40, 40, 40, 40, 40, 40, 300]);
      if (loud()) { snd.say('Phones up!'); snd.sfx.roll(T.up); }
      break;
    case 'reveal:':
      snd.buzz(isMe(t.out.odd) ? [400] : 60);
      if (loud() || isMe(t.out.odd)) snd.sfx.liar();
      if (loud()) setTimeout(() => view?.phase === 'reveal' && snd.say(`${P(t.out.odd).name}'s phone lied!`), 1100);
      break;
    case 'end:': snd.sfx.tada(); break;
    default:
  }
}

function loop() {
  if (view && line) {
    const [b, i] = beat();
    const id = `${turnKey()}:${view.phase}:${view.from}:${b}`;
    if (id !== lastBeat) {
      // Someone who was away for a moment should not hear the whole scene at once.
      const start = view.phase === 'act' && b === 'twist' ? T.blind : view.phase === 'close' && i >= 0 ? T.closeIn + i * T.close : 0;
      const late = now() - view.from - start;
      if (id.split(':')[1] !== lastBeat.split(':')[1] || view.phase === 'read') window.scrollTo(0, 0);
      lastBeat = id;
      if (view.phase === 'count' || late < 1600) cue(b, i);
      draw();
    }
    if (view.phase === 'pick' && view.until) {
      const s = Math.ceil((view.until - now()) / 1000);
      if (s !== lastSecond && s <= 5 && s > 0) snd.sfx.tick();
      lastSecond = s;
    }
    const spin = app.querySelector('[data-spin]');
    if (spin && view.turn) {
      const n = Math.floor((now() - view.from) / 380);
      if (spin.dataset.at !== String(n)) {
        spin.dataset.at = n;
        const p = P(view.turn.cast[n % view.turn.cast.length]);
        spin.innerHTML = `<div class="tile ${crewClass(p.crew)}">${faceSVG(p.face, 'shifty')}<span class="nm">${esc(p.name)}</span></div>`;
      }
    }
    if ((view.phase === 'read' || view.phase === 'reveal') && Math.floor((now() - view.from) / 1000) !== loop.sec) {
      loop.sec = Math.floor((now() - view.from) / 1000);
      if (loop.sec === Math.ceil(T.stuck / 1000) || loop.sec === Math.ceil(T.anyoneNext / 1000)) draw();
    }
  }
  if (lostAt && Date.now() - lostAt > 1500 && !app.querySelector('.lost')) draw();
}
setInterval(loop, 60);

let wake = null;
async function stayAwake() {
  if (!line || document.visibilityState !== 'visible' || (wake && !wake.released)) return;
  try { wake = await navigator.wakeLock?.request('screen'); } catch { /* low battery */ }
}
document.addEventListener('visibilitychange', () => { stayAwake(); if (document.visibilityState === 'visible') snd.unlock(); });

/* --------------------------------------------------------------- the line */

const on = {
  view(v, serverNow, c) {
    const first = !view;
    view = v;
    skew = serverNow - Date.now();
    lostAt = 0;
    code = c;
    if (v.seen) mem.set('seen', mergeSeen(mem.get('seen', ''), v.seen));
    if (code) history.replaceState(null, '', `/?r=${code}`);
    if (first && ui.after) { const f = ui.after; ui.after = null; f(); }
    ui.busy = false;
    if (v.phase !== 'read') ui.holding = false;
    if (v.phase === 'lobby') ui.argued = '';
    loop();
    draw();
  },
  error(m) { ui.busy = false; toast(m); draw(); },
  lost() { lostAt ||= Date.now(); },
  gone(m) { drop(); toast(m); },
};
function drop() {
  line?.stop();
  line = null;
  view = null;
  code = null;
  one = false;
  lostAt = 0;
  ui.sheet = null;
  ui.page = 'home';
  ui.busy = false;
  snd.stopMusic();
  tape.close();
  history.replaceState(null, '', '/');
  draw();
}
const send = (m) => line?.send(m);
const joinMe = () => send({ t: 'join', name: ui.name, face: ui.face, seen: mem.get('seen', '') });

/* ---------------------------------------------------------------- taps */

const ACT = {
  home() { ui.page = 'home'; history.replaceState(null, '', '/'); },
  new() { ui.page = 'who'; ui.code = ''; },
  joinpage() { ui.page = 'join'; },
  gojoin() { if (ui.code.length === 4) ui.page = 'who'; },
  face() { ui.face = randomFace(); },
  enter() {
    if (!ui.name.trim()) return;
    mem.set('me', { name: ui.name.trim(), face: ui.face });
    ui.busy = true;
    if (line) return joinMe();
    ui.after = joinMe;
    line = connect({ code: ui.code || null, create: !ui.code, key, on });
    stayAwake();
  },
  one() { one = true; line = local({ key, seen: mem.get('seen', ''), fresh: true, on }); stayAwake(); },
  resume() { one = true; line = local({ key, seen: '', fresh: false, on }); stayAwake(); },
  async share() {
    const url = `${location.origin}/?r=${code}`;
    if (navigator.share) { try { await navigator.share({ title: 'Lights, Liar, Action!', text: `Join our game, code ${code}`, url }); } catch { /* closed */ } return; }
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast(url); }
  },
  close() { ui.sheet = null; },
  menu() { ui.sheet = { kind: 'menu' }; },
  rules() { ui.sheet = { kind: 'rules' }; },
  settings() { ui.sheet = { kind: 'settings' }; },
  add() { ui.adding = ''; ui.addFace = randomFace(); ui.sheet = { kind: 'add' }; ui.focus = 'adding'; },
  addface() { ui.addFace = randomFace(); },
  addgo() {
    if (!ui.adding.trim()) return;
    send({ t: 'join', name: ui.adding, face: ui.addFace });
    ui.adding = '';
    const box = document.getElementById('adding');
    if (box) box.value = '';
    ui.addFace = randomFace();
    if (one) ui.focus = 'adding';
    else ui.sheet = null;
  },
  person(d) { ui.sheet = { kind: 'person', id: d.id }; },
  reface(d) {
    const f = randomFace();
    send({ t: 'look', id: d.id, face: f });
    if (isMe(d.id) && !one && d.id === view.me.ids[0]) { ui.face = f; mem.set('me', { name: ui.name, face: f }); }
  },
  crew(d) { send({ t: 'crew', id: d.id, crew: d.c }); },
  leave(d) {
    const last = isMe(d.id) && view.me.ids.length === 1 && !one;
    send({ t: 'leave', id: d.id });
    ui.sheet = null;
    if (last) setTimeout(drop, 150);
  },
  set(d) { send({ t: 'set', [d.n]: JSON.parse(d.v) }); },
  shuffle() { send({ t: 'shuffle' }); },
  start() { send({ t: 'start' }); },
  got(d) { send({ t: 'got', id: d.id }); },
  redeal() { send({ t: 'redeal' }); },
  drop() { send({ t: 'redeal', drop: true }); },
  action(_, el) { el.classList.add('snap'); setTimeout(() => send({ t: 'action' }), 140); },
  async film() {
    try {
      await tape.open();
      send({ t: 'cam', on: true });
    } catch { toast('The camera isn’t allowed. You can switch it on in your browser’s settings.'); }
  },
  unfilm() { tape.close(); send({ t: 'cam', on: false }); ui.sheet = null; },
  clip(d) { ui.clip = d.c; },
  slow() { ui.slow = !ui.slow; },
  point() {
    if (ui.point) return;
    const steps = ['One', 'Two', 'Three', 'Point!'];
    const tk = turnKey();
    steps.forEach((w, i) => setTimeout(() => {
      if (view?.phase !== 'pick' || turnKey() !== tk) { ui.point = null; return; }
      ui.point = w;
      snd.say(w, { rate: 1.2 });
      if (i < 3) snd.sfx.beep(); else snd.sfx.clap();
      draw();
    }, i * 800));
    setTimeout(() => { ui.point = null; ui.argued = tk; if (view) draw(); }, 4600);
  },
  vote(d) { snd.sfx.pin(); snd.buzz(30); send({ t: 'vote', b: d.b, pick: d.id }); },
  board() { ui.card = turnKey(); },
  next() { send({ t: 'next' }); window.scrollTo(0, 0); },
  again() { send({ t: 'again' }); },
  stop() { ui.sheet = null; send({ t: 'stop' }); },
  quit() { if (!one) for (const id of view.me.ids) send({ t: 'leave', id }); setTimeout(drop, 150); },
  mute() { snd.setMuted(!snd.isMuted()); if (snd.isMuted()) snd.stopMusic(); },
  playreel(_, el) { if (el.paused) el.play().catch(() => {}); else el.pause(); },
  sharereel(d) { const r = tape.clips.find((c) => c.id === d.r); if (r) tape.share(r.all, `lights-liar-action-${r.id}`); },
};

document.addEventListener('click', (e) => {
  snd.unlock();
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled) return;
  if (!['vote', 'action'].includes(el.dataset.a)) snd.sfx.tap();
  ACT[el.dataset.a]?.(el.dataset, el);
  draw();
  if (ui.focus) { document.getElementById(ui.focus)?.focus(); ui.focus = null; }
});
document.addEventListener('input', (e) => {
  const k = e.target.dataset?.i;
  if (!k) return;
  if (k === 'code') {
    ui.code = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (e.target.value !== ui.code) e.target.value = ui.code;
  } else ui[k] = e.target.value;
  draw();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.sheet) { ui.sheet = null; draw(); return; }
  if (e.key === 'Enter' && e.target.dataset?.i) {
    e.preventDefault();
    snd.unlock();
    ACT[{ code: 'gojoin', name: 'enter', adding: 'addgo' }[e.target.dataset.i]]();
    draw();
    if (ui.focus) { document.getElementById(ui.focus)?.focus(); ui.focus = null; }
  }
  if ((e.key === ' ' || e.key === 'Enter') && e.target.dataset?.hold && !e.repeat) { e.preventDefault(); grab(e.target); }
});
document.addEventListener('keyup', (e) => { if (e.target.dataset?.hold) letGo(); });

/* Hold to read: anything that ends the touch shuts the slate again. */
let heldAt = 0;
let heldKey = '';
function grab(el) {
  const m = view?.turn?.mine.find((x) => x.id === el.dataset.hold);
  if (!m) return;
  snd.unlock();
  heldAt = Date.now();
  heldKey = `${turnKey()}:${m.id}:${m.text}`;
  ui.holding = true;
  snd.buzz(15);
  draw();
}
function letGo() {
  if (!ui.holding) return;
  ui.holding = false;
  if (Date.now() - heldAt > 350) ui.held[heldKey] = true;
  draw();
}
document.addEventListener('pointerdown', (e) => { const el = e.target.closest('[data-hold]'); if (el) { e.preventDefault(); grab(el); } });
for (const ev of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(ev, letGo);
document.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-hold]')) e.preventDefault(); });

/* ----------------------------------------------------------------- start */

const asked = new URLSearchParams(location.search).get('r')?.toUpperCase() || '';
if (/^[A-Z]{4}$/.test(asked)) {
  // Refreshing puts you straight back in your seat; a new phone gets asked its name.
  ui.code = asked;
  line = connect({ code: asked, create: false, key, on });
  stayAwake();
}
draw();
