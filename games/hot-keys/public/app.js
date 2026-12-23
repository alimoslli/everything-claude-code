/** The phone in your hand: draws whatever the rules say this phone may see. */
import { MOST_TEAMS, T, TRAPS, mergeSeen } from '/engine.js';
import { LABELS, label } from '/labels.js';
import * as snd from '/sound.js';
import { esc, morph } from '/dom.js';
import { connect, local, savedLocal } from '/net.js';
import qrcode from '/qrcode.mjs';

/* ----------------------------------------------------------------- state */

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const mem = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem(`hk:${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`hk:${k}`, JSON.stringify(v)); } catch { /* private mode */ } },
};
const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => (b % 36).toString(36)).join('');
const key = mem.get('key') || randomKey();
mem.set('key', key);

let line = null; // the live room, or the one-phone game
let one = false;
let code = null;
let view = null;
let skew = 0;
let lostAt = 0;
/** Things only this phone cares about. */
const ui = { page: 'home', sheet: null, code: '', name: mem.get('name', ''), adding: '', asked: null, bang: null, flash: 0, thrown: null, just: null, busy: false, struck: false };

const now = () => Date.now() + skew;
const P = (id) => view.players.find((p) => p.id === id);
const inPairs = () => !one && view.set.split === 'pairs';
const mate = () => (view && !one && !inPairs() ? 'a teammate' : 'your partner');
/** A pair goes by its own names. Safe to put in a page as it is. */
const teamName = (id) => {
  const m = inPairs() ? members(id).map((p) => esc(p.name)) : [];
  return m.length ? listOf(m) : LABELS[id].name;
};
/** Card text, with proper apostrophes. */
const say = (t) => esc(t.replaceAll("'", '’'));
const listOf = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} &amp; ${a.at(-1)}`);
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const isMe = (id) => view.me.ids.includes(id);
/** The clock is running for this phone's own team. */
const isUp = () => view.turn && !view.turn.judge && view.me.team === view.turn.team;

let toastTimer = 0;
function toast(t) {
  toastEl.textContent = t;
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 3200);
}

/* ---------------------------------------------------------------- pieces */

const FLAME = '<svg class="fl flame" viewBox="0 0 60 70" aria-hidden="true"><g class="o"><path d="M31 1q4 13 14 23 11 12 9 25-3 20-24 20T6 49Q4 35 15 25q2 6 6 8Q20 14 31 1z" fill="#ff7a00"/><path d="M31 30q3 7 9 12 6 7 4 14-3 11-14 11T16 56q-1-8 6-14 1 4 4 5-1-10 5-17z" fill="#ffd60a"/></g></svg>';
const SPARK = '<svg viewBox="0 0 60 70" aria-hidden="true"><path d="M31 1q4 13 14 23 11 12 9 25-3 20-24 20T6 49Q4 35 15 25q2 6 6 8Q20 14 31 1z" fill="#ff7a00"/><path d="M31 30q3 7 9 12 6 7 4 14-3 11-14 11T16 56q-1-8 6-14 1 4 4 5-1-10 5-17z" fill="#ffd60a"/></svg>';
const RAYS = `<svg class="rays" viewBox="-100 -100 200 200" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<path d="M0 0L-12 -140H12z" fill="#ff7a00" transform="rotate(${(i * 360) / 14})"/>`).join('')}</svg>`;
const KEY = '<svg class="key" viewBox="0 0 132 60" aria-hidden="true"><path fill-rule="evenodd" d="M30 4a26 26 0 0 1 25 19h71l6 7-6 8h-8v13h-9V38h-8v9h-9v-9H55A26 26 0 1 1 30 4zm-7 17a9 9 0 1 0 0 18 9 9 0 0 0 0-18z" fill="currentColor"/></svg>';
const ICON = {
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l6-5v16l-6-5H3z" fill="currentColor"/><path d="M16 8q3 4 0 8M19 5q5 7 0 14" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l6-5v16l-6-5H3z" fill="currentColor"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v3H3zM3 10.500h18v3H3zM3 16h18v3H3z" fill="currentColor"/></svg>',
};
const ico = (name, act, text) => `<button class="ico" data-a="${act}" aria-label="${text}">${ICON[name]}</button>`;
const btn = (text, act, { cls = '', data = '', off = false } = {}) => `<button class="btn ${cls}" data-a="${act}" ${data} ${off ? 'disabled' : ''}>${text}</button>`;
const link = (text, act, data = '') => `<button class="link" data-a="${act}" ${data}>${text}</button>`;
const lab = (id) => `<span class="lab" data-keep="${id}">${label(id)}</span>`;
const who = (id, small = '') => `<div class="who">${lab(id)}<h2>${teamName(id)}${small ? `<small>${small}</small>` : ''}</h2></div>`;
const members = (id) => view.players.filter((p) => p.team === id);

/** A slip of the thumb gets taken back up here, well away from the answers. */
function bar(slip = null) {
  const playing = view.turn;
  const left = slip ? `<button class="oops" data-a="undo" data-i="${slip.i}" data-k="oops">Oops, not “${say(slip.text)}”</button>` : playing ? view.double ? 'Last round<span class="x2">x2</span>' : `Round ${view.lap} of ${view.laps}` : code ? `Code ${code}` : '';
  return `<header class="bar"><span>${left}</span><span class="tools">${ico(snd.isMuted() ? 'mute' : 'sound', 'mute', snd.isMuted() ? 'Turn sound on' : 'Turn sound off')}${ico('menu', 'menu', 'Menu')}</span></header>`;
}
const screen = (field, body, cls = '') => {
  document.body.dataset.field = field;
  return `<section class="screen ${cls}" data-k="s">${body}</section>`;
};
const topic = (t, size = '') => `<h1 class="topic ${size === true ? 's' : `${size} ${t.length > 40 ? 'm' : ''}`}">${say(t)}</h1>`;
const secs = () => Math.max(0, Math.ceil((view.until - now()) / 1000));

/** A match burning down. Its length is what is left of a full clock. */
const burnt = (total) => `${Math.max(0, Math.min(100, ((view.until - now()) / total) * 100)).toFixed(1)}%`;
function fuse(total, number = false) {
  return `<div class="clock" data-k="clock"><div class="fuse ${view.until - now() < 12000 ? 'late' : ''}"><i data-fuse="${total}" style="width:${burnt(total)}">${FLAME}</i></div>${number ? `<strong class="num" data-secs>${secs()}</strong>` : ''}</div>`;
}

/* ------------------------------------------------------- before the game */

function home() {
  return screen('blue', `
    <div class="lid" data-keep="lid"><svg viewBox="0 0 390 430" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g fill="#ffbf00">${Array.from({ length: 18 }, (_, i) => `<path d="M195 268L163 -240H227z" transform="rotate(${i * 20} 195 268)"/>`).join('')}</g>
      <g class="flame"><g class="o"><path d="M200 112q10 38 44 66 38 34 31 80-10 62-80 62t-80-62q-6-40 31-70 6 18 19 24-2-62 35-100z" fill="#e0152f"/><path d="M200 186q9 24 29 40 21 20 14 45-9 36-47 36t-47-36q-4-25 20-44 3 13 12 16-3-32 19-57z" fill="#ff7a00"/></g></g>
      <g transform="rotate(9 196 292)"><path d="M182 328h28v130h-28z" fill="#0f4bd0"/><path d="M202 328h8v130h-8z" fill="#0a2c86"/><path d="M210 362h24v15h-24zM210 388h34v15h-34z" fill="#0a2c86"/>
      <path fill-rule="evenodd" d="M196 240a50 50 0 1 1 0 100 50 50 0 0 1 0-100zm0 16a16 16 0 1 0 0 32 16 16 0 0 0 0-32z" fill="#0f4bd0"/><path d="M227 251a50 50 0 0 1-31 89 50 50 0 0 1-16-3 50 50 0 0 0 47-86z" fill="#0a2c86"/></g>
      ${[[40, 1], [82, 0], [310, 0], [352, 1]].map(([x, b]) => `<g transform="rotate(${b ? 5 : -3} ${x} 430)"><path d="M${x - 9} 350h18v90h-18z" fill="${b ? '#241512' : '#f3d9a4'}"/><path d="M${x + 3} 350h6v90h-6z" fill="${b ? '#0e0706' : '#dcb877'}"/><ellipse cx="${x}" cy="346" rx="16" ry="20" fill="${b ? '#241512' : '#e0152f'}"/></g>`).join('')}
    </svg><h1>Hot Keys</h1></div>
    <p class="lead">A fast shouting game for teams of two. Throw the keys, beat the clock, don’t hit a trap.</p>
    <div class="stack">
      ${savedLocal() ? btn('Carry on with your game', 'resume', { cls: 'alt' }) : ''}
      ${btn('Start a game', 'new')}
      ${btn('Join a game', 'joinpage', { cls: 'alt' })}
      <div class="spread">${link('How to play', 'rules')}${link('Only one phone?', 'one')}</div>
    </div>`, 'home');
}
function joinPage() {
  return screen('blue', `
    <div class="grow"><h1>What’s the code?</h1>
    <input id="code" data-i="code" value="${esc(ui.code)}" maxlength="4" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="ABCD" aria-label="Four letter code">
    <p>It’s on the phone of whoever started the game. Or just scan their QR code.</p></div>
    <div class="end stack">${btn('Next', 'gojoin', { off: ui.code.length !== 4 })}<div class="center">${link('Back', 'home')}</div></div>`);
}
function namePage(joining) {
  return screen('blue', `
    <div class="grow"><h1>Your name?</h1>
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
    qrSvg = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR code to join" shape-rendering="crispEdges"><path d="M-2-2h${n + 4}v${n + 4}h-${n + 4}z" fill="#fff"/><path d="${d}" fill="#241512"/></svg>`;
    qrFor = code;
  }
  return `<span class="qr" data-keep="${code}">${qrSvg}</span>`;
}

/** What a trap costs. Not everybody has room to get up. */
const costs = () => `<div class="ask"><b>Hit a trap?</b><div class="seg" role="group" aria-label="Hit a trap?">${[[true, 'Swap seats'], [false, `Lose ${T.boom / 1000} seconds`]].map(([v, t]) => `<button data-a="seats" data-v="${v ? 1 : ''}" aria-pressed="${view.set.seats === v}">${t}</button>`).join('')}</div></div>`;

function lobby() {
  const host = view.me.host;
  const n = view.players.length;
  if (one) {
    return screen('blue', `${bar()}
      <h1>How many teams?</h1>
      <div class="step">${btn('&minus;', 'fewer', { off: view.set.n <= 2 })}<strong>${view.set.n}</strong>${btn('+', 'more', { off: view.set.n >= MOST_TEAMS })}</div>
      <ul class="teams">${view.teams.map((t) => `<li data-k="${t.id}">${lab(t.id)}<b>${teamName(t.id)}</b></li>`).join('')}</ul>
      <p>Get into twos and pick an animal each. The phone gets passed around, and it works without internet.</p>
      ${costs()}
      <div class="end stack">${btn('Start', 'start')}<div class="spread">${link('Other animals', 'shuffle')}${link('How to play', 'rules')}</div></div>`);
  }
  const duo = inPairs();
  // Long names need the whole width.
  const few = !duo || view.players.some((p) => p.name.length > 9);
  const nm = (p) => {
    const can = isMe(p.id) || host;
    return `<${can ? 'button' : 'span'} class="nm ${isMe(p.id) ? 'me' : ''} ${p.on ? '' : 'off'}" data-k="${p.id}" ${can ? `data-a="person" data-id="${p.id}"` : ''}>${esc(p.name)}</${can ? 'button' : 'span'}>`;
  };
  return screen('blue', `${bar()}
    <button class="invite" data-a="share">${qr()}<span><small>Scan it, or tap to share</small><strong>${code}</strong><small>${esc(location.host)}</small></span></button>
    ${view.note ? `<p class="note">${esc(view.note)}</p>` : ''}
    ${host ? `<div class="seg" role="group" aria-label="Teams">${[['pairs', 'Teams of two'], [2, 'Two big teams']].map(([v, t]) => `<button data-a="split" data-v="${v}" aria-pressed="${v === view.set.split}">${t}</button>`).join('')}</div>` : ''}
    <ul class="teams ${few ? 'few' : ''} ${duo ? 'duo' : ''}">${view.teams.map((t) => {
      const list = members(t.id);
      return `<li data-k="${t.id}">${lab(t.id)}<div>${duo ? '' : `<b>${teamName(t.id)}</b>`}<div class="names">${list.map(nm).join('')}${duo && list.length === 1 ? '<span class="nm gap">needs a partner</span>' : list.length ? '' : '<span class="nm gap">Nobody yet</span>'}</div></div></li>`;
    }).join('')}</ul>
    ${host ? costs() : ''}
    <p class="tip">${KEY}<span>Put some keys on the table. You’ll be throwing them.</span></p>
    <div class="end stack">
      ${host ? `${btn(n < 2 ? 'Waiting for friends' : 'Start', 'start', { off: n < 2 })}<div class="spread">${link('Shuffle teams', 'shuffle')}${link('Someone has no phone?', 'add')}</div>`
        : `<p class="big center">Waiting for ${esc(view.players.find((p) => p.host)?.name ?? 'the host')} to start</p><div class="spread">${link('How to play', 'rules')}${link('Someone has no phone?', 'add')}</div>`}
    </div>`, 'lobby');
}

/* -------------------------------------------------------------- one turn */

const matches = (list, act, { tight = false, dim = false } = {}) => `<ul class="sticks ${tight ? 'tight' : ''}">${list.map((a) => {
  const boom = a.said && a.hot;
  const cls = boom ? `boom ${ui.just === a.i ? 'just' : ''}` : a.said ? 'lit' : a.hot || a.mine ? 'hot' : '';
  const right = a.right ?? '';
  return `<li data-k="m${a.i}"><button class="match ${cls}" ${act ? `data-a="${act}" data-i="${a.i}" data-on="${(act === 'burn' ? a.mine : a.said) ? '' : '1'}"` : ''} aria-pressed="${!!(a.said || a.mine)}" ${act && !dim ? '' : 'disabled'}><span>${say(a.text)}</span>${right}${a.said && !boom || (a.hot || a.mine) && !a.said ? FLAME : ''}</button></li>`;
}).join('')}</ul>`;

/** One phone standing in for a team that has none: hand it over first. */
function handOver(id) {
  return screen('blue', `${bar()}<div class="grow center"><p class="big">Give the phone to</p><div class="champ">${lab(id)}</div><h1>${teamName(id)}</h1><p class="big">${teamName(view.turn.team)}: don’t look!</p></div>
    <div class="end">${btn('We have it', 'took')}</div>`);
}

/** Every rival phone dropped off in the middle of a turn: offer them this one. */
const lend = () => (view.turn.pass && !view.turn.held ? `<div class="center">${link('Their phones went off? Give them this one', 'took')}</div>` : '');

function burnScreen() {
  const t = view.turn;
  if (t.pass && !t.held) return handOver(t.pass);
  if (!t.judge) {
    return screen('yellow', `${bar()}
      <div class="grow center">${isUp() ? `<div class="champ">${lab(t.team)}</div><h1>You’re up!</h1><p class="big">The others are setting ${TRAPS} traps. Grab the keys, and don’t look at their phones.</p>` : `<h1>Setting ${TRAPS} traps</h1>`}</div>
      ${view.until ? fuse(T.burn) : ''}
      ${t.of > 1 ? `<p class="center">${t.ready} of ${t.of} phones ready</p>` : ''}`);
  }
  const picked = t.answers.filter((a) => a.mine).length;
  const more = TRAPS - picked;
  const list = t.answers.map((a) => ({ ...a, right: a.heat && !t.pass ? `<span class="heat" style="flex:none" aria-label="${a.heat} picked this">${SPARK.repeat(Math.min(4, a.heat))}</span>` : '' }));
  return screen('blue', `${bar()}
    ${topic(t.topic, true)}
    <p class="soft lines">${more === TRAPS ? `Trap ${TRAPS} answers you think ${teamName(t.team)} will say. If they hit one, you get a point.` : more ? `<b>Pick ${more} more</b>` : t.pass ? '<b>All set!</b>' : `<b>${t.of > 1 && t.ready < t.of ? `Set. Waiting for ${many(t.of - t.ready, 'phone')}` : 'All set!'}</b>`}</p>
    ${view.until ? fuse(T.burn) : ''}
    ${matches(list, 'burn', { tight: !!t.pass })}
    <div class="end stack">${t.pass ? btn(more ? `Pick ${more} more` : 'Traps are set', 'done', { off: more > 0 }) : ''}
    ${t.swapped || picked === TRAPS ? '' : `<div class="center">${link('Bad card? Get another', 'swap')}</div>`}</div>`);
}

const striker = (text) => `<button class="striker ${ui.struck ? 'on' : ''}" data-strike="1" data-k="striker" aria-label="${text}"><i class="m">${FLAME}</i><span>${text}</span></button>`;

function readyScreen() {
  const t = view.turn;
  if (t.judge) {
    if (t.pass) {
      return screen('blue', `${bar()}<p class="big">Read this out loud:</p>${topic(t.topic)}
        <p class="big">When ${teamName(t.team)} say an answer on the list, tap it. The ding tells them to throw the keys.</p>
        <div class="end">${striker('Light it to start')}</div>`);
    }
    return screen('blue', `${bar()}${topic(t.topic, true)}${matches(t.answers, '', { dim: true })}
      <div class="end"><p class="big center">Red is trapped. When you hear an answer, tap it.</p>${view.me.host ? `<div class="spread">${link('They’re not here? Skip', 'skip')}${link('Start for them', 'strike')}</div>` : ''}</div>`);
  }
  if (!isUp()) return screen('yellow', `${bar()}<div class="grow center"><div class="champ">${lab(t.team)}</div><h1>${teamName(t.team)}</h1></div>`);
  return screen('yellow', `${bar()}
    <div class="grow"><h1>Who has the keys?</h1><ul class="how">
      <li>Only the one <b>holding the keys</b> can talk.</li>
      <li>Hear the <b>ding</b>? Throw them to ${mate()}.</li>
      <li>Hit a <b>trap</b>? ${view.set.seats ? 'Swap seats, then carry on.' : `You lose ${T.boom / 1000} seconds.`}</li></ul></div>
    <div class="end stack">${lend()}${striker('Light it to start')}</div>`);
}

function countScreen() {
  const n = Math.max(1, secs());
  return screen(view.turn.judge ? 'blue' : 'yellow', `<div class="grow center"><p class="countn pop" data-k="n${n}">${n}</p></div>`);
}

/** They have to swap seats now. Said on every phone, so nobody gets away with it. */
const SWAP = 7000;
const swapping = () => { const h = view.turn.said.findLast((x) => x.hot); return view.set.seats && h && now() - h.at < SWAP; };

function shoutScreen() {
  const t = view.turn;
  if (t.judge) {
    const last = t.said.at(-1);
    const slip = last?.mine && now() - last.at < T.undo ? last : null;
    return screen('blue', `${bar(slip)}${topic(t.topic, true)}${fuse(t.ms, true)}
      ${matches(t.answers.map((a) => ({ ...a, right: a.said ? `<b>${a.hot ? 'TRAP' : view.double ? '+2' : '+1'}</b>` : '' })), 'hit')}
      <div class="end center">${swapping() ? '<p class="note">Wait! They swap seats first.</p>' : '<p class="soft">Not sure? Count it.</p>'}</div>`);
  }
  const good = t.said.filter((h) => !h.hot).length;
  const left = t.size - t.said.length;
  return screen('yellow', `${bar()}${topic(t.topic, 'big')}${fuse(t.ms, true)}
    ${swapping() ? '<p class="note swap">Swap seats! The clock is running.</p>' : ''}
    <ul class="got" aria-live="polite">${t.said.map((h) => `<li class="${h.hot ? 'b' : ''}" data-k="g${h.i}">${say(h.text)}</li>`).join('')}</ul>
    ${lend()}
    <div class="tray"><div class="stand" aria-hidden="true">${Array.from({ length: t.size }, (_, i) => { const h = t.said[i]; return `<i class="${h ? (h.hot ? 'b' : 'lit') : ''}">${h && !h.hot ? FLAME : ''}</i>`; }).join('')}</div>
    <div class="box">${good ? `${good} right, ` : ''}${left ? `${left} to go` : 'that’s all of them!'}</div>
    ${ui.thrown ? `<div class="throw" data-k="t${ui.thrown}">${KEY}<strong>Throw!</strong></div>` : ''}</div>`);
}

/** Whose trap it was. The people who set it deserve to be blamed by name. */
const thanks = (by) => {
  const names = [...new Set(by.map((b) => (b.name ? esc(b.name) : teamName(b.team))))];
  return names.length ? `Set by ${names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : listOf(names)}` : '';
};

function table() {
  const list = [...view.teams].sort((a, b) => b.score - a.score);
  return `<ul class="table ${list.length < 4 ? 'few' : ''}">${list.map((t) => `<li data-k="${t.id}">${lab(t.id)}<span class="t">${teamName(t.id)}</span><strong class="num">${t.score}</strong></li>`).join('')}</ul>`;
}
/** Every score in one row, small enough to sit above the answers. */
const strip = (gains) => `<ul class="strip ${view.teams.length > 6 ? 'rows' : ''}">${view.teams.map((t) => {
  const add = gains[t.id] || 0;
  const up = view.turn.team === t.id;
  return `<li class="${up ? 'up' : ''}" data-k="${t.id}" aria-label="${teamName(t.id)} ${t.score + add}">${lab(t.id)}<strong class="num">${t.score + add}</strong>${add && !up ? `<em>+${add}</em>` : ''}</li>`;
}).join('')}</ul>`;

function checkScreen() {
  const t = view.turn;
  // Same order as during the shout, so nothing moves under anybody's thumb.
  const list = t.answers.map((a) => ({
    ...a,
    right: a.said ? `<b>${a.hot ? 'TRAP' : view.double ? '+2' : '+1'}</b>` : '',
  }));
  const wait = !view.me.host && now() - view.from < T.anyoneNext;
  // The tap that rang the bell was a slip: this phone can take it back.
  const slip = t.ended && now() - t.ended.at < T.undo ? t.ended : null;
  return screen('blue', `${bar(slip)}
    <div class="gain"><strong class="pop" data-k="g${t.gain}">+${t.gain}</strong>${who(t.team, `${t.good} right${view.double ? ', double points' : ''}${t.booms ? `, hit ${many(t.booms, 'trap')}` : ''}`)}</div>
    ${strip(t.gains)}
    <p class="soft">Missed one, or tapped a wrong one? Tap to fix it.</p>
    ${matches(list, 'fix', { tight: true })}
    <div class="stick-end">${wait ? `<p class="center">Waiting for ${esc(view.players.find((p) => p.host)?.name ?? 'the host')}</p>` : btn(t.last ? 'Who won?' : `Next: ${teamName(t.next)}`, 'next')}</div>`);
}

function endScreen() {
  const e = view.end;
  const w = e.winners;
  const title = !w.length ? 'Nobody scored' : w.length > 1 ? 'It’s a draw!' : `${teamName(w[0])} win!`;
  const people = w.length === 1 && !inPairs() ? members(w[0]).map((p) => esc(p.name)) : [];
  const rows = [
    e.best && [e.best.team, `Best turn: ${e.best.n} right`, `${teamName(e.best.team)}, “${say(e.best.topic)}”`],
    e.fire && P(e.fire.id) && [P(e.fire.id).team, `Best trapper: ${esc(P(e.fire.id).name)}`, `Caught people ${e.fire.n} times`],
    e.burnt && [e.burnt.id, `Hit the most traps: ${teamName(e.burnt.id)}`, many(e.burnt.n, 'trap')],
  ].filter(Boolean);
  return screen('yellow', `${bar()}
    <h1 class="center pop" data-k="w">${title}</h1>
    ${w.length ? `<div class="champ ${w.length > 1 ? 'many' : ''}">${w.map(lab).join('')}</div>` : ''}
    ${people.length ? `<p class="big center"><b>${listOf(people)}</b></p>` : ''}
    ${table()}
    ${rows.length ? `<ul class="awards">${rows.map(([t, a, b]) => `<li>${lab(t)}<div><b>${a}</b><span>${b}</span></div></li>`).join('')}</ul>` : ''}
    <div class="stick-end">${view.me.host ? btn('Play again', 'again') : `<p class="center">Again? Ask ${esc(view.players.find((p) => p.host)?.name ?? 'the host')}</p>`}</div>`);
}

/* ---------------------------------------------------------------- sheets */

const RULES = () => `<ol class="rules">
  <li>Play in twos. Put some keys on the table.</li>
  <li>Your turn? The others see your 10 answers first and secretly trap ${TRAPS}.</li>
  <li>You get ${T.shout / 1000} seconds. Only the one holding the keys can talk. Right answer? Ding! Throw the keys to ${mate()}.</li>
  <li>${view && !view.set.seats ? `Hit a trap? You lose ${T.boom / 1000} seconds` : `Hit a trap? Swap seats with ${mate()} while the clock runs`}, and whoever set it gets a point.</li>
  <li>The last round counts double. Most points wins.</li></ol>
  <p>Answer in English or Arabic. It’s the idea that counts, not the exact word.</p>`;

function sheet() {
  if (!ui.sheet) return '';
  const { kind, id } = ui.sheet;
  let body = '';
  if (kind === 'rules') body = `<h2>How to play</h2>${RULES()}`;
  if (kind === 'add') {
    body = `<h2>Who has no phone?</h2><p>They play like everybody else. They just can’t set traps.</p>
      <div class="addrow"><input id="adding" data-i="adding" value="${esc(ui.adding)}" maxlength="12" autocomplete="off" autocorrect="off" enterkeyhint="done" placeholder="Name" aria-label="Name">${btn('Add', 'addgo', { off: !ui.adding.trim() })}</div>`;
  }
  if (kind === 'same') {
    body = `<h2>There’s already a ${esc(ui.asked.name)}</h2><p>Is that you, on another phone?</p>
      <div class="stack">${btn('Yes, that’s me', 'same')}${btn('No, change my name', 'close', { cls: 'alt' })}</div>`;
  }
  if (kind === 'person') {
    const p = P(id);
    if (!p) return '';
    const opts = view.teams.map((t) => `<button data-a="team" data-id="${id}" data-t="${t.id}" aria-pressed="${p.team === t.id}">${lab(t.id)}<span>${members(t.id).length ? listOf(members(t.id).map((x) => esc(x.name))) : teamName(t.id)}</span></button>`);
    if (view.set.split === 'pairs' && view.teams.length < MOST_TEAMS && members(p.team).length > 1) opts.push(`<button data-a="team" data-id="${id}" data-t="new"><span>A new team</span></button>`);
    body = `<h2>${isMe(id) ? 'Who are you with?' : `Who is ${esc(p.name)} with?`}</h2><div class="pickteam">${opts.join('')}</div>
      <div class="center">${link(isMe(id) ? 'Leave the game' : `Remove ${esc(p.name)}`, 'leave', `data-id="${id}"`)}</div>`;
  }
  if (kind === 'menu') {
    body = `${code ? `<div class="invite">${qr()}<span><small>Late friends can still join</small><strong>${code}</strong></span></div>` : ''}
      ${view.turn ? table() : ''}
      ${btn('How to play', 'rules', { cls: 'slim' })}
      ${view.turn && !one ? btn('Someone has no phone?', 'add', { cls: 'slim alt' }) : ''}
      ${view.me.host && ['burn', 'ready'].includes(view.phase) ? btn('Skip this turn', 'skip', { cls: 'slim alt' }) : ''}
      ${view.me.host && view.turn ? btn('End the game now', 'stop', { cls: 'slim alt' }) : ''}
      ${view.me.host && view.turn ? `<div class="center">${view.players.filter((p) => !p.on).map((p) => link(`${esc(p.name)} left? Remove`, 'leave', `data-id="${p.id}"`)).join(' ')}</div>` : ''}
      <div class="center">${link(one ? 'Close this game' : 'Leave this game', 'quit')}</div>`;
  }
  return `<div class="veil" data-a="close" data-k="veil"></div><div class="sheet" role="dialog" aria-modal="true" data-k="sheet-${kind}">${body}<div class="center">${link('Close', 'close')}</div></div>`;
}

/* ------------------------------------------------------------------ draw */

const PHASES = { lobby, burn: burnScreen, ready: readyScreen, count: countScreen, shout: shoutScreen, check: checkScreen, end: endScreen };

function draw() {
  let html;
  if (!line) html = ui.page === 'join' ? joinPage() : ui.page === 'name' ? namePage(ui.code) : home();
  else if (!view) html = screen('blue', '<div class="grow center"><h2>One second</h2></div>');
  else if (!view.me.ids.length && !one) html = namePage(code);
  else html = PHASES[view.phase]();
  if (ui.bang) html += `<div class="bang" data-k="b${ui.bang.at}">${RAYS}<div><b>It’s a trap!</b><span>${say(ui.bang.text)}</span><strong>${view?.set.seats ? 'Swap seats!' : `Minus ${T.boom / 1000} seconds`}</strong><em>${thanks(ui.bang.by)}</em></div></div>`;
  if (ui.flash) html += `<div class="flash" data-k="f${ui.flash}"></div>`;
  if (lostAt && Date.now() - lostAt > 1500) html += '<div class="lost" role="status" data-k="lost">Reconnecting</div>';
  morph(app, html + (view || ui.sheet?.kind === 'rules' ? sheet() : ''));
}

/* ------------------------------------------------------ sound and timing */

/** The host's phone keeps the beat, so twenty tablas don't fight. */
const loud = () => one || view.me.host;
let lastBeat = '';
let lastSecond = 0;

/** Something opened: light it, or blow it up. */
function opened(h, n) {
  // It happened while this phone was asleep. Nobody wants to hear about it now.
  if (now() - h.at > 2500) return;
  if (h.hot) {
    snd.sfx.boom();
    snd.buzz([300, 60, 120]);
    const at = Date.now();
    ui.just = h.i;
    if (view.turn.judge) { ui.flash = at; setTimeout(() => { if (ui.flash === at) { ui.flash = 0; ui.just = null; draw(); } }, 520); }
    else { ui.bang = { ...h, at }; setTimeout(() => { if (ui.bang?.at === at) { ui.bang = null; draw(); } }, 1500); }
  } else {
    snd.sfx.hit(n);
    snd.buzz(view.turn.judge ? 30 : 90);
    const at = Date.now();
    ui.thrown = at;
    setTimeout(() => { if (ui.thrown === at) { ui.thrown = null; draw(); } }, 900);
  }
}

function cue() {
  switch (view.phase) {
    case 'burn':
      snd.stopBeat();
      if (view.turn.judge || isUp()) snd.buzz([60, 60, 60]);
      break;
    case 'ready': if (isUp()) snd.buzz([120, 60, 120]); break;
    case 'shout':
      snd.sfx.strike();
      snd.buzz(200);
      if (loud()) snd.startBeat(view.until - now(), view.turn.ms);
      break;
    case 'check': snd.stopBeat(); snd.sfx.bell(); snd.buzz([80, 40, 80, 40, 200]); break;
    case 'end': snd.stopBeat(); snd.sfx.win(); break;
    default: snd.stopBeat();
  }
}

function loop() {
  if (view && line) {
    const id = `${view.phase}:${view.from}`;
    if (id !== lastBeat) {
      const late = now() - view.from;
      ui.since = Date.now();
      if (view.phase !== 'count') ui.struck = false;
      if (view.phase === 'burn' && lastBeat.startsWith('lobby')) ui.sheet = null;
      if (id.split(':')[0] !== lastBeat.split(':')[0]) window.scrollTo(0, 0);
      lastBeat = id;
      if (late < 2500 || view.phase === 'shout') cue();
      else snd.stopBeat();
      draw();
    }
    const s = view.until ? secs() : -1;
    if (s !== lastSecond) {
      lastSecond = s;
      const el = app.querySelector('[data-secs]');
      if (el) el.textContent = s;
      if (view.phase === 'count' && s > 0) { snd.sfx.count(); draw(); }
      if (view.phase === 'shout') {
        if (s <= 5 && s > 0) snd.sfx.tick();
        // One drummer at a time, and they come in late if the sound was off.
        if (!loud()) snd.stopBeat(); else if (!snd.beating()) snd.startBeat(view.until - now(), view.turn.ms);
        draw();
      }
      if (view.phase === 'burn' && s <= 5 && s > 0 && view.turn.judge) snd.sfx.tick();
    }
    const stick = view.until ? app.querySelector('[data-fuse]') : null;
    if (stick) stick.style.width = burnt(+stick.dataset.fuse);
    // Buttons that come and go while everybody looks at the score.
    const waited = now() - view.from;
    const step = view.phase !== 'check' ? 0 : waited > T.anyoneNext ? 3 : waited > T.undo ? 2 : 1;
    if (step !== loop.step) { loop.step = step; draw(); }
  }
  if (lostAt && Date.now() - lostAt > 1500 && !app.querySelector('.lost')) draw();
}
setInterval(loop, 60);

let wake = null;
async function stayAwake() {
  if (!line || document.visibilityState !== 'visible' || (wake && !wake.released)) return;
  try { wake = await navigator.wakeLock?.request('screen'); } catch { /* low battery */ }
}
document.addEventListener('visibilitychange', () => { stayAwake(); if (document.visibilityState === 'visible') { snd.unlock(); draw(); } });

/* --------------------------------------------------------------- the line */

const saidIn = (v) => v?.turn?.said ?? v?.turn?.answers?.filter((a) => a.said) ?? [];
const on = {
  view(v, serverNow, c) {
    const before = view;
    view = v;
    // The smallest gap ever seen is the most honest clock.
    const gap = serverNow - Date.now();
    skew = before ? Math.max(skew, gap) : gap;
    lostAt = 0;
    code = c;
    if (v.seen) mem.set('seen', mergeSeen(mem.get('seen', ''), v.seen));
    if (code) history.replaceState(null, '', `/?r=${code}`);
    if (!before && ui.after) { const f = ui.after; ui.after = null; f(); }
    ui.busy = false;
    if (before?.phase === 'shout' && before.turn.n === v.turn?.n && before.from === (v.phase === 'shout' ? v.from : before.from) && ['shout', 'check'].includes(v.phase)) {
      const had = new Set(saidIn(before).map((h) => h.i));
      saidIn(v).filter((h) => !had.has(h.i)).forEach((h) => opened(h, saidIn(v).filter((x) => !x.hot).length - 1));
      if (v.phase === 'shout' && v.until !== before.until) snd.hurry(v.until - now());
    }
    loop();
    draw();
  },
  error(m, ask) {
    ui.busy = false;
    if (ask) ui.sheet = { kind: 'same' }; else toast(m);
    draw();
  },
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
  Object.assign(ui, { after: null, sheet: null, page: 'home', busy: false, bang: null, flash: 0, thrown: null, struck: false });
  snd.stopBeat();
  history.replaceState(null, '', '/');
  draw();
}
const send = (m) => line?.send(m);
const join = (m) => { ui.asked = m; send(m); };
const joinMe = () => join({ t: 'join', name: ui.name.trim(), seen: mem.get('seen', '') });
/** Everything about a card says which card, in case it changed on the way. */
const play = (m) => send({ ...m, n: view.turn?.n });

/* ---------------------------------------------------------------- taps */

const ACT = {
  home() { ui.page = 'home'; history.replaceState(null, '', '/'); },
  new() { ui.page = 'name'; ui.code = ''; ui.focus = 'name'; },
  joinpage() { ui.page = 'join'; ui.focus = 'code'; },
  gojoin() { if (ui.code.length === 4) { ui.page = 'name'; ui.focus = 'name'; } },
  enter() {
    if (!ui.name.trim()) return;
    mem.set('name', ui.name.trim());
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
    if (navigator.share) { try { await navigator.share({ title: 'Hot Keys', text: `Join our game of Hot Keys. The code is ${code}`, url }); } catch { /* closed */ } return; }
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast(url); }
  },
  close() { ui.sheet = null; },
  menu() { ui.sheet = { kind: 'menu' }; },
  rules() { ui.sheet = { kind: 'rules' }; },
  add() { ui.adding = ''; ui.sheet = { kind: 'add' }; ui.focus = 'adding'; },
  addgo() {
    if (!ui.adding.trim()) return;
    join({ t: 'join', name: ui.adding.trim() });
    ui.adding = '';
    ui.sheet = null;
  },
  person(d) { ui.sheet = { kind: 'person', id: d.id }; },
  team(d) { send({ t: 'team', id: d.id, team: d.t }); ui.sheet = null; },
  leave(d) {
    const last = isMe(d.id) && view.me.ids.length === 1;
    send({ t: 'leave', id: d.id });
    ui.sheet = null;
    if (last) setTimeout(drop, 150);
  },
  seats(d) { send({ t: 'set', seats: !!d.v }); },
  split(d) { send({ t: 'set', split: d.v === 'pairs' ? 'pairs' : +d.v }); },
  fewer() { send({ t: 'set', n: view.set.n - 1 }); },
  more() { send({ t: 'set', n: view.set.n + 1 }); },
  shuffle() { send({ t: 'shuffle' }); },
  start() { send({ t: 'start' }); },
  took() { send({ t: 'took' }); },
  same() { ui.sheet = null; join({ ...ui.asked, same: true }); },
  skip() { ui.sheet = null; send({ t: 'skip' }); },
  burn(d) { snd.sfx.tap(); snd.buzz(20); play({ t: 'burn', i: +d.i, on: !!d.on }); },
  done() { send({ t: 'done' }); },
  swap() { send({ t: 'swap' }); },
  strike() { strike(); },
  hit(d) { if (d.on) play({ t: 'hit', i: +d.i }); },
  undo(d) { play({ t: 'undo', i: +d.i }); },
  fix(d) { snd.sfx.tap(); play({ t: 'fix', i: +d.i, on: !!d.on }); },
  next() { send({ t: 'next' }); window.scrollTo(0, 0); },
  again() { send({ t: 'again' }); },
  stop() { ui.sheet = null; send({ t: 'stop' }); },
  quit() { if (!one) for (const id of view.me.ids) send({ t: 'leave', id }); setTimeout(drop, 150); },
  mute() { snd.setMuted(!snd.isMuted()); },
};

/** These buttons land where another one just was, so a double tap must not reach them. */
const FRESH = ['fix', 'next', 'took', 'done', 'again', 'skip', 'strike'];
const tooSoon = () => Date.now() - (ui.since ?? 0) < 700;

document.addEventListener('click', (e) => {
  snd.unlock();
  if (e.target.closest('[data-strike]')) return void (e.detail === 0 && strike());
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled || (FRESH.includes(el.dataset.a) && tooSoon())) return;
  if (!['hit', 'burn', 'fix'].includes(el.dataset.a)) snd.sfx.tap();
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
});

/* Strike the match: drag it along the box, or just tap. */
function strike() {
  if (ui.struck || view?.phase !== 'ready' || tooSoon()) return;
  ui.struck = true;
  snd.unlock();
  snd.sfx.strike();
  snd.buzz(60);
  draw();
  setTimeout(() => send({ t: 'go' }), 420);
  // If the line was down, the match can be struck again.
  setTimeout(() => { if (view?.phase === 'ready') { ui.struck = false; draw(); } }, 2500);
}
let drag = null;
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-strike]');
  if (!el || ui.struck) return;
  snd.unlock();
  drag = { el, x: e.clientX };
  el.classList.add('held');
});
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = Math.max(0, e.clientX - drag.x);
  drag.el.style.setProperty('--x', `${Math.min(130, dx)}px`);
  if (dx > 70) { drag.el.classList.remove('held'); drag = null; strike(); }
});
for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, () => {
  if (!drag) return;
  drag.el.classList.remove('held');
  drag.el.style.removeProperty('--x');
  drag = null;
  if (ev === 'pointerup') strike();
});

/* ----------------------------------------------------------------- start */

const asked = new URLSearchParams(location.search).get('r')?.toUpperCase() || '';
if (/^[A-Z]{4}$/.test(asked)) {
  // Refreshing puts you straight back in your seat; a new phone gets asked its name.
  ui.code = asked;
  line = connect({ code: asked, create: false, key, on });
  stayAwake();
}
// Fetch every weight now: one-phone games go on after the signal is gone.
for (const w of [500, 800, 900]) document.fonts?.load(`${w} 20px Alegreya`).catch(() => {});
draw();
