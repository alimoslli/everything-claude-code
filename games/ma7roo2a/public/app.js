/** The phone in your hand: draws whatever the rules say this phone may see. */
import { PAIRS_UP_TO, MOST_TEAMS, T, TRAPS, mergeSeen } from '/engine.js';
import { LABELS, label } from '/labels.js';
import * as snd from '/sound.js';
import { esc, morph } from '/dom.js';
import { connect, local, savedLocal } from '/net.js';
import qrcode from '/qrcode.mjs';

/* ----------------------------------------------------------------- state */

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const mem = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem(`m7:${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`m7:${k}`, JSON.stringify(v)); } catch { /* private mode */ } },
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
const ui = { page: 'home', sheet: null, code: '', name: mem.get('name', ''), adding: '', asked: null, bang: null, flash: 0, just: null, busy: false, struck: false };

const now = () => Date.now() + skew;
const P = (id) => view.players.find((p) => p.id === id);
const teamName = (id) => LABELS[id].name;
/** Card text, with proper apostrophes. */
const say = (t) => esc(t.replaceAll("'", '’'));
const listOf = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} w ${a.at(-1)}`);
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
  const left = slip ? `<button class="oops" data-a="undo" data-i="${slip.i}" data-k="oops">La2, mesh “${say(slip.text)}”</button>` : playing ? view.double ? 'A5er laffa<span class="x2">x2</span>' : `Laffa ${view.lap}/${view.laps}` : code ? `Code ${code}` : '';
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
      <g class="flame"><g class="o"><path d="M200 128q10 34 38 60 32 32 26 70-9 54-68 54t-68-54q-5-36 26-62 5 16 16 22-2-56 30-90z" fill="#e0152f"/><path d="M200 200q8 20 24 34 17 18 12 38-8 32-40 32t-40-32q-3-22 17-38 3 11 11 14-3-28 16-48z" fill="#ff7a00"/></g></g>
      <path d="M180 296h32v140h-32z" fill="#f3d9a4"/><path d="M202 296h10v140h-10z" fill="#dcb877"/><ellipse cx="196" cy="292" rx="27" ry="33" fill="#241512"/>
      ${[[40, 1], [82, 0], [310, 0], [352, 1]].map(([x, b]) => `<g transform="rotate(${b ? 5 : -3} ${x} 430)"><path d="M${x - 9} 350h18v90h-18z" fill="${b ? '#241512' : '#f3d9a4'}"/><path d="M${x + 3} 350h6v90h-6z" fill="${b ? '#0e0706' : '#dcb877'}"/><ellipse cx="${x}" cy="346" rx="16" ry="20" fill="${b ? '#241512' : '#e0152f'}"/></g>`).join('')}
    </svg><h1>ma7roo2a!</h1></div>
    <p class="lead">10 egabat f 60 sanya. Bas el ba2yeen shafohom 2ablko w 7ara2o 3. 2olto wa7da menhom? BOOM.</p>
    <div class="stack">
      ${savedLocal() ? btn('Resume game', 'resume', { cls: 'alt' }) : ''}
      ${btn('Start a game', 'new')}
      ${btn('Join a game', 'joinpage', { cls: 'alt' })}
      <div class="center">${link('Mobile wa7ed bas? Play on one phone', 'one')}</div>
    </div>`, 'home');
}
function joinPage() {
  return screen('blue', `
    <div class="grow"><h1>El code eh?</h1>
    <input id="code" data-i="code" value="${esc(ui.code)}" maxlength="4" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="ABCD" aria-label="Four letter code">
    <p>It’s on the phone of whoever started the game. Or just scan their QR code.</p></div>
    <div class="end stack">${btn('Yalla', 'gojoin', { off: ui.code.length !== 4 })}<div class="center">${link('Back', 'home')}</div></div>`);
}
function namePage(joining) {
  return screen('blue', `
    <div class="grow"><h1>El esm?</h1>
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

function lobby() {
  const host = view.me.host;
  const n = view.players.length;
  if (one) {
    return screen('blue', `${bar()}
      <h1>Kam fer2a?</h1>
      <div class="step">${btn('&minus;', 'fewer', { off: view.set.n <= 2 })}<strong>${view.set.n}</strong>${btn('+', 'more', { off: view.set.n >= MOST_TEAMS })}</div>
      <ul class="teams">${view.teams.map((t) => `<li data-k="${t.id}">${lab(t.id)}<b>${teamName(t.id)}</b></li>`).join('')}</ul>
      <p>Kol fer2a te5tar 7ayawan. El mobile haylef 3aleko, w men gheir net.</p>
      <div class="end stack">${btn('Yalla beena', 'start')}<div class="spread">${link('7ayawanat tanya', 'shuffle')}${link('How to play', 'rules')}</div></div>`);
  }
  const split = view.set.split;
  const seg = [['pairs', 'Pairs'], [2, '2 teams'], [3, '3'], [4, '4']];
  // Long names need the whole width.
  const few = split !== 'pairs' || view.players.some((p) => p.name.length > 9);
  const nm = (p) => {
    const can = isMe(p.id) || host;
    return `<${can ? 'button' : 'span'} class="nm ${isMe(p.id) ? 'me' : ''} ${p.on ? '' : 'off'}" data-k="${p.id}" ${can ? `data-a="person" data-id="${p.id}"` : ''}>${esc(p.name)}</${can ? 'button' : 'span'}>`;
  };
  return screen('blue', `${bar()}
    <button class="invite" data-a="share">${qr()}<span><small>Scan aw eb3ato el link</small><strong>${code}</strong><small>${esc(location.host)}</small></span></button>
    ${view.note ? `<p class="note">${esc(view.note)}</p>` : ''}
    ${host ? `<div class="seg" role="group" aria-label="Teams">${seg.map(([v, t]) => `<button data-a="split" data-v="${v}" aria-pressed="${v === split}" ${v === 'pairs' && n > PAIRS_UP_TO ? 'disabled' : ''}>${t}</button>`).join('')}</div>` : ''}
    <ul class="teams ${few ? 'few' : ''}">${view.teams.map((t) => {
      const list = members(t.id);
      return `<li data-k="${t.id}">${lab(t.id)}<div><b>${teamName(t.id)}</b><div class="names">${list.map((p, i) => (few || !i ? nm(p) : `<span class="and">w ${nm(p)}</span>`)).join('')}${list.length === 1 && !few ? '<span class="nm gap">w ...</span>' : list.length ? '' : '<span class="nm gap">Lessa fadya</span>'}</div></div></li>`;
    }).join('')}</ul>
    <div class="end stack">
      ${host ? `${btn(n < 2 ? 'Mestanneen el nas' : 'Yalla beena', 'start', { off: n < 2 })}<div class="spread">${link('Shuffle', 'shuffle')}${link('7ad ma3ahoosh mobile?', 'add')}</div>`
        : `<p class="big center">El start 3and ${esc(view.players.find((p) => p.host)?.name ?? 'el host')}</p><div class="spread">${link('How to play', 'rules')}${link('7ad ma3ahoosh mobile?', 'add')}</div>`}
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
  return screen('blue', `${bar()}<div class="grow center"><p class="big">El mobile ma3</p><div class="champ">${lab(id)}</div><h1>${teamName(id)}</h1><p class="big">${teamName(view.turn.team)} maybossoosh!</p></div>
    <div class="end">${btn('El mobile ma3ana', 'took')}</div>`);
}

/** Every rival phone dropped off in the middle of a turn: offer them this one. */
const lend = () => (view.turn.pass && !view.turn.held ? `<div class="center">${link('El ba2yeen fasalo? Eddolhom el mobile', 'took')}</div>` : '');

function burnScreen() {
  const t = view.turn;
  if (t.pass && !t.held) return handOver(t.pass);
  if (!t.judge) {
    return screen('yellow', `${bar()}
      <div class="grow center">${isUp() ? `<div class="champ">${lab(t.team)}</div><h1>Esta3eddo!</h1><p class="big">El ba2yeen bye7ra2o ${TRAPS} egabat. Eskoto, w matbossoosh 3ala mobilathom.</p>` : `<h1>Bye7ra2o ${TRAPS}</h1>`}</div>
      ${view.until ? fuse(T.burn) : ''}
      <p class="center">7ara2o ${t.ready}/${t.of}</p>`);
  }
  const picked = t.answers.filter((a) => a.mine).length;
  const list = t.answers.map((a) => ({ ...a, right: a.heat && !t.pass ? `<span class="heat" style="flex:none" aria-label="${a.heat} picked this">${SPARK.repeat(Math.min(4, a.heat))}</span>` : '' }));
  return screen('blue', `${bar()}
    ${topic(t.topic, true)}
    <p class="soft">E7ra2o el ${TRAPS} elly ${teamName(t.team)} akeed hay2olohom. Fel serr!</p>
    ${view.until ? fuse(T.burn) : ''}
    ${matches(list, 'burn', { tight: !!t.pass })}
    <div class="end stack">${t.pass ? btn(picked < TRAPS ? `Ba2y ${TRAPS - picked}` : '7ara2nahom', 'done', { off: picked < TRAPS }) : `<p class="big center">${picked < TRAPS ? `Ba2y ${TRAPS - picked}` : t.of > 1 ? `7ara2o ${t.ready}/${t.of}` : 'Tamam!'}</p>`}
    ${t.swapped || picked === TRAPS ? '' : `<div class="center">${link('El card mesh 7elw? Ghayarooh', 'swap')}</div>`}</div>`);
}

const striker = (text) => `<button class="striker ${ui.struck ? 'on' : ''}" data-strike="1" data-k="striker" aria-label="${text}"><i class="m">${FLAME}</i><span>${text}</span></button>`;

function readyScreen() {
  const t = view.turn;
  if (t.judge) {
    if (t.pass) {
      return screen('blue', `${bar()}<p class="big">E2ro da b soot 3aly:</p>${topic(t.topic)}
        <p class="big">Ay egaba ${teamName(t.team)} y2olooha, doso 3aleha.</p>
        <div class="end">${striker('Walla3o el kabreet!')}</div>`);
    }
    return screen('blue', `${bar()}${topic(t.topic, true)}${matches(t.answers, '', { dim: true })}
      <div class="end"><p class="big center">El a7mar et7ara2. ${teamName(t.team)} 2alo egaba? Doso 3aleha.</p>${view.me.host ? `<div class="spread">${link('Mesh mawgoodeen? Skip', 'skip')}${link('Nebda2 e7na', 'strike')}</div>` : ''}</div>`);
  }
  if (!isUp()) return screen('yellow', `${bar()}<div class="grow center"><div class="champ">${lab(t.team)}</div><h1>Dor ${teamName(t.team)}</h1></div>`);
  return screen('yellow', `${bar()}
    <div class="grow"><h1>7ara2o ${TRAPS}. Yalla!</h1><p class="big">Walla3o, yetla3 el card. 2olo elly yegy f balko b soot 3aly. Ma7roo2a? -10 sawany.</p>${t.longer ? '<p class="big"><b>70 sanya, 3ashan ento a2al.</b></p>' : ''}</div>
    <div class="end stack">${lend()}${striker('Walla3o!')}</div>`);
}

function countScreen() {
  const n = Math.max(1, secs());
  return screen(view.turn.judge ? 'blue' : 'yellow', `<div class="grow center"><p class="countn pop" data-k="n${n}">${n}</p></div>`);
}

function shoutScreen() {
  const t = view.turn;
  if (t.judge) {
    const last = t.said.at(-1);
    const slip = last?.mine && now() - last.at < T.undo ? last : null;
    return screen('blue', `${bar(slip)}${topic(t.topic, true)}${fuse(t.ms, true)}
      ${matches(t.answers.map((a) => ({ ...a, right: a.said ? `<b>${a.hot ? 'BOOM' : '+1'}</b>` : '' })), 'hit')}
      <div class="end center"><p class="soft">Mesh met2akdeen? E7sebooha.</p></div>`);
  }
  const good = t.said.filter((h) => !h.hot).length;
  return screen('yellow', `${bar()}${topic(t.topic, 'big')}${fuse(t.ms, true)}
    <ul class="got" aria-live="polite">${t.said.map((h) => `<li class="${h.hot ? 'b' : ''}" data-k="g${h.i}">${say(h.text)}</li>`).join('')}</ul>
    ${lend()}
    <div class="tray"><div class="stand" aria-hidden="true">${Array.from({ length: t.size }, (_, i) => { const h = t.said[i]; return `<i class="${h ? (h.hot ? 'b' : 'lit') : ''}">${h && !h.hot ? FLAME : ''}</i>`; }).join('')}</div>
    <div class="box">${good ? `${good} sa7. ` : ''}${t.said.length < t.size ? `Lessa ${t.size - t.said.length}` : 'Kollohom!'}</div></div>`);
}

const thanks = (by) => {
  const names = by.map((b) => b.name).filter(Boolean);
  if (names.length) return `Shokran ya ${names.slice(0, 2).map(esc).join(' w ya ')}`;
  return by.length ? `Da shoghl ${teamName(by[0].team)}` : '';
};

function table() {
  const list = [...view.teams].sort((a, b) => b.score - a.score);
  return `<ul class="table ${list.length < 4 ? 'few' : ''}">${list.map((t) => `<li data-k="${t.id}">${lab(t.id)}<span class="t">${teamName(t.id)}</span><strong class="num">${t.score}</strong></li>`).join('')}</ul>`;
}
/** Every score in one row, small enough to sit above the answers. */
const strip = (gain) => `<ul class="strip">${view.teams.map((t) => {
  const add = view.turn.team === t.id ? gain : 0;
  return `<li class="${view.turn.team === t.id ? 'up' : ''}" data-k="${t.id}" aria-label="${teamName(t.id)} ${t.score + add}">${lab(t.id)}<strong class="num">${t.score + add}</strong></li>`;
}).join('')}</ul>`;

function checkScreen() {
  const t = view.turn;
  // Same order as during the shout, so nothing moves under anybody's thumb.
  const list = t.answers.map((a) => ({
    ...a,
    right: a.said ? `<b>${a.hot ? 'BOOM' : view.double ? '+2' : '+1'}</b>` : '',
  }));
  const wait = !view.me.host && now() - view.from < T.anyoneNext;
  // The tap that rang the bell was a slip: this phone can take it back.
  const slip = t.ended && now() - t.ended.at < T.undo ? t.ended : null;
  return screen('blue', `${bar(slip)}
    <div class="gain"><strong class="pop" data-k="g${t.gain}">+${t.gain}</strong>${who(t.team, `${t.good} sa7${view.double ? ' x2' : ''}${t.booms ? `, ${t.booms} BOOM` : ''}`)}</div>
    ${strip(t.gain)}
    <p class="soft">Fatetna egaba, aw wa7da ghalat? Doso 3aleha.</p>
    ${matches(list, 'fix', { tight: true })}
    <div class="stick-end">${wait ? '<p class="center">El host haykamel</p>' : btn(t.last ? 'Meen keseb?' : `Elly ba3do: ${teamName(t.next)}`, 'next')}</div>`);
}

function endScreen() {
  const e = view.end;
  const w = e.winners;
  const title = !w.length ? 'Wala 7ad keseb' : w.length > 1 ? 'Ta3adol!' : `${teamName(w[0])} kesbo!`;
  const people = w.length === 1 ? members(w[0]).map((p) => esc(p.name)) : [];
  const rows = [
    e.best && [e.best.team, `A2wa dor: ${e.best.n} sa7`, `${teamName(e.best.team)}, “${say(e.best.topic)}”`],
    e.fire && P(e.fire.id) && [P(e.fire.id).team, `El walla3a: ${esc(P(e.fire.id).name)}`, `W2e3o fel fa5 ${e.fire.n > 1 ? `${e.fire.n} marrat` : 'marra'}`],
    e.burnt && [e.burnt.id, `Aktar nas et7ara2o: ${teamName(e.burnt.id)}`, `${e.burnt.n} BOOM`],
  ].filter(Boolean);
  return screen('yellow', `${bar()}
    <h1 class="center pop" data-k="w">${title}</h1>
    ${w.length ? `<div class="champ ${w.length > 1 ? 'many' : ''}">${w.map(lab).join('')}</div>` : ''}
    ${people.length ? `<p class="big center"><b>${listOf(people)}</b></p>` : ''}
    ${table()}
    ${rows.length ? `<ul class="awards">${rows.map(([t, a, b]) => `<li>${lab(t)}<div><b>${a}</b><span>${b}</span></div></li>`).join('')}</ul>` : ''}
    <div class="stick-end">${view.me.host ? btn('Kaman game', 'again') : '<p class="center">Kaman game? 3and el host</p>'}</div>`);
}

/* ---------------------------------------------------------------- sheets */

const RULES = `<ol class="rules">
  <li>Fer2a btel3ab. El ba2yeen shayfeen el card w el 10 egabat, w bye7ra2o 3 fel serr.</li>
  <li>El fer2a twalla3, yetla3 el card, w 60 sanya egabat. El ba2yeen ydoso 3ala elly yesma3ooh.</li>
  <li>Egaba sa7? +1. Egaba ma7roo2a? BOOM, 10 sawany yro7o.</li>
  <li>A5er laffa? Sa7 b +2. A3la score yeksab.</li></ol>
  <p>Fe 5ena2 3ala egaba? E7sebooha, sa7 aw BOOM.</p>`;

function sheet() {
  if (!ui.sheet) return '';
  const { kind, id } = ui.sheet;
  let body = '';
  if (kind === 'rules') body = `<h2>Ezay nel3ab</h2>${RULES}`;
  if (kind === 'add') {
    body = `<h2>Meen ma3ahoosh mobile?</h2><p>Hayel3ab fe fer2a 3ady, bas men gheir mobile.</p>
      <div class="addrow"><input id="adding" data-i="adding" value="${esc(ui.adding)}" maxlength="12" autocomplete="off" autocorrect="off" enterkeyhint="done" placeholder="Name" aria-label="Name">${btn('Add', 'addgo', { off: !ui.adding.trim() })}</div>`;
  }
  if (kind === 'same') {
    body = `<h2>${esc(ui.asked.name)} already fel game</h2><p>Nafs el sha5s, bas mobile tany?</p>
      <div class="stack">${btn('Aywa, nafs el sha5s', 'same')}${btn('La2, esm tany', 'close', { cls: 'alt' })}</div>`;
  }
  if (kind === 'person') {
    const p = P(id);
    if (!p) return '';
    const opts = view.teams.map((t) => `<button data-a="team" data-id="${id}" data-t="${t.id}" aria-pressed="${p.team === t.id}">${lab(t.id)}<span>${members(t.id).map((x) => esc(x.name)).join(' w ') || teamName(t.id)}</span></button>`);
    if (view.set.split === 'pairs' && view.teams.length < MOST_TEAMS && members(p.team).length > 1) opts.push(`<button data-a="team" data-id="${id}" data-t="new"><span>Fer2a gdeeda</span></button>`);
    body = `<h2>${esc(p.name)} ma3 meen?</h2><div class="pickteam">${opts.join('')}</div>
      <div class="center">${link(isMe(id) ? 'Leave the game' : `Remove ${esc(p.name)}`, 'leave', `data-id="${id}"`)}</div>`;
  }
  if (kind === 'menu') {
    body = `${code ? `<div class="invite">${qr()}<span><small>Late friends can still join</small><strong>${code}</strong></span></div>` : ''}
      ${view.turn ? table() : ''}
      ${btn('How to play', 'rules', { cls: 'slim' })}
      ${view.turn && !one ? btn('7ad ma3ahoosh mobile?', 'add', { cls: 'slim alt' }) : ''}
      ${view.me.host && ['burn', 'ready'].includes(view.phase) ? btn(`Skip ${teamName(view.turn.team)}`, 'skip', { cls: 'slim alt' }) : ''}
      ${view.me.host && view.turn ? btn('End the game now', 'stop', { cls: 'slim alt' }) : ''}
      ${view.me.host && view.turn ? `<div class="center">${view.players.filter((p) => !p.on).map((p) => link(`${esc(p.name)} mashy? Remove`, 'leave', `data-id="${p.id}"`)).join(' ')}</div>` : ''}
      <div class="center">${link(one ? 'Close this game' : 'Leave this game', 'quit')}</div>`;
  }
  return `<div class="veil" data-a="close" data-k="veil"></div><div class="sheet" role="dialog" aria-modal="true" data-k="sheet-${kind}">${body}<div class="center">${link('Close', 'close')}</div></div>`;
}

/* ------------------------------------------------------------------ draw */

const PHASES = { lobby, burn: burnScreen, ready: readyScreen, count: countScreen, shout: shoutScreen, check: checkScreen, end: endScreen };

function draw() {
  let html;
  if (!line) html = ui.page === 'join' ? joinPage() : ui.page === 'name' ? namePage(ui.code) : home();
  else if (!view) html = screen('blue', '<div class="grow center"><h2>Sanya...</h2></div>');
  else if (!view.me.ids.length && !one) html = namePage(code);
  else html = PHASES[view.phase]();
  if (ui.bang) html += `<div class="bang" data-k="b${ui.bang.at}">${RAYS}<div><strong>ma7roo2a!</strong><span>${say(ui.bang.text)}</span><em>10 sawany ra7o</em><em>${thanks(ui.bang.by)}</em></div></div>`;
  if (ui.flash) html += `<div class="flash" data-k="f${ui.flash}"></div>`;
  if (lostAt && Date.now() - lostAt > 1500) html += '<div class="lost" role="status" data-k="lost">Reconnecting</div>';
  morph(app, html + (view ? sheet() : ''));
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
    snd.buzz(30);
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
  Object.assign(ui, { after: null, sheet: null, page: 'home', busy: false, bang: null, flash: 0, struck: false });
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
    if (navigator.share) { try { await navigator.share({ title: 'Ma7roo2a!', text: `Yalla nel3ab Ma7roo2a, el code ${code}`, url }); } catch { /* closed */ } return; }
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
draw();
