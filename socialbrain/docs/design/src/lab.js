const P = SBPrint, DPR = 2;
const TH = { dark: { ink: '#f3efe8', accent: '#ffb26b', grain: 0.22 }, light: { ink: '#1d1a16', accent: '#e4472b', grain: 0.85 } };
const themeOf = (el) => (el.closest('.light') ? 'light' : 'dark');
// draw a print into a .stage element; opts in CSS px
function printInto(el, o) {
  const w = o.w, h = o.h; el.style.width = w + 'px'; el.style.height = h + 'px';
  const c = document.createElement('canvas'); c.width = w * DPR; c.height = h * DPR; c.style.width = w + 'px'; c.style.height = h + 'px';
  el.appendChild(c);
  const th = TH[o.theme || themeOf(el)];
  const d = Object.assign({ total: 40 }, th, o, { R: o.R * DPR, cx: (o.cx == null ? w / 2 : o.cx) * DPR, cy: (o.cy == null ? h / 2 : o.cy) * DPR });
  P.draw(c.getContext('2d'), d);
  const css = Object.assign({}, d, { R: o.R, cx: d.cx / DPR, cy: d.cy / DPR });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width', w); svg.setAttribute('height', h); el.appendChild(svg);
  return { o: css, svg, el };
}
function line(svg, pts, cls) {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  p.setAttribute('points', pts.map((q) => q.join(',')).join(' ')); p.setAttribute('fill', 'none');
  p.setAttribute('stroke', cls === 'acc' ? 'var(--acc)' : 'var(--ink)'); p.setAttribute('stroke-width', 1.1); p.setAttribute('opacity', cls === 'acc' ? 1 : 0.55);
  svg.appendChild(p); return p;
}
function dot(svg, x, y, cls, r) {
  const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', r || 3.2); c.setAttribute('fill', cls === 'acc' ? 'var(--acc)' : 'var(--ink)'); svg.appendChild(c);
}
// labels down one side with elbow leaders to ridges. specs: [{k, nx, bottom, title, sub, acc}]
function callouts(pr, specs, side, x, opt) {
  opt = opt || {};
  const items = specs.map((s) => Object.assign({}, s, { at: P.locate(pr.o, s.k, s.nx, s.bottom) })).filter((s) => s.at);
  items.sort((a, b) => a.at[1] - b.at[1]);
  const gap = opt.gap || 62; let y = opt.top == null ? -1e9 : opt.top;
  for (const s of items) { s.y = Math.max(s.at[1], y); y = s.y + (s.h || gap); }
  if (opt.bottom != null) { let over = y - gap - opt.bottom; for (let i = items.length - 1; i >= 0 && over > 0; i--) { items[i].y -= over; over = i > 0 ? Math.max(0, items[i - 1].y + (items[i - 1].h || gap) - items[i].y) : 0; } }
  for (const s of items) {
    const ex = side === 'r' ? x - 14 : x + 14, kx = side === 'r' ? Math.max(s.at[0] + 20, ex - 60) : Math.min(s.at[0] - 20, ex + 60);
    line(pr.svg, [s.at, [kx, s.y + 11], [ex, s.y + 11]], s.acc ? 'acc' : ''); dot(pr.svg, s.at[0], s.at[1], s.acc ? 'acc' : '');
    const d = document.createElement('div'); d.className = 'co ' + side;
    d.style.top = s.y + 'px'; if (side === 'r') d.style.left = x + 'px'; else d.style.left = (x - 250) + 'px';
    d.innerHTML = '<b' + (s.acc ? ' class="acc"' : '') + '>' + s.title + '</b>' + (s.sub || '');
    pr.el.appendChild(d);
  }
  return items;
}
const kOf = (ridges, label) => ridges.findIndex((r) => r && r.item && r.item.label.toLowerCase() === label.toLowerCase());
const bandRange = (ridges, band) => { const ks = ridges.map((r, i) => (r && r.item && r.item.band === band ? i : -1)).filter((i) => i >= 0); return ks.length ? [ks[0], ks[ks.length - 1]] : null; };
// API match (or stored introduction reason) -> what crosses the seam
function pairSpec(me, e, extra) {
  const links = [], fresh = [], outer = [], show = [], seen = new Set();
  const mine = (me.intents || []).find((i) => i.kind === e.for_intent);
  if (mine) links.push({ yours: mine.title.replace(/^Find /, ''), band: 'seeking', theirs: 'the same', exact: true, text: ['What you each want', e.headline.replace(/^Possible ([aeiou])/, 'An $1').replace(/^Possible /, 'A ') + '.'] });
  const ev = (rs, they) => { for (const r of rs || []) for (const x of r.evidence || []) {
    const key = x.yours + '|' + x.theirs; if (seen.has(key)) continue; seen.add(key);
    const need = r.feature === 'skill_complement';
    links.push({ yours: x.yours, theirs: x.theirs, exact: x.exact, band: need && !they ? 'seeking' : null,
      text: need ? (they ? [x.yours, 'They need it. You have it.'] : [x.theirs, 'You need ' + x.yours + '. They have it.']) : x.exact ? [x.yours, 'On both prints.'] : [x.yours + ' and ' + x.theirs, 'Close, not the same: the line is broken.'] });
  } };
  ev(e.reasons, false); ev(e.for_them, true);
  for (const c of e.context || []) {
    if (c.feature === 'geo') links.push({ yours: me.user.city, theirs: me.user.city, exact: true, text: [c.detail.replace(/^You are both in /, '').replace(/\.$/, '').replace(/^(\w+), about/, '$1, about'), 'Close enough to meet.'] });
    if (c.feature === 'availability') for (const a of (me.attributes.availability || [])) if (c.detail.includes(a.label)) links.push({ yours: a.label, theirs: a.label, exact: true, text: [a.label, 'Both free then.'] });
    if (c.feature === 'path') for (const p of c.mutuals || []) outer.push({ text: [p.name, 'Knows you both.'] });
    if (c.feature === 'new') (c.labels || []).forEach((l, i) => fresh.push({ label: l, lead: i === 0, text: [l, i === 0 ? 'Theirs, not yours. Ask them about it.' : 'Theirs, not yours.'] }));
    if (c.feature === 'new_from_you') (c.labels || []).forEach((l) => show.push(l));
  }
  return Object.assign({ links, fresh, outer, show }, extra || {});
}
const flat = (items) => Object.entries(items || {}).flatMap(([dim, xs]) => xs.map((x) => Object.assign({ dim }, x)));
// someone else's print, from what you have been shown of them
function ridgesForOther(items, forWhat) {
  const out = [];
  const lw = (s) => String(s || '').toLowerCase();
  for (const f of forWhat || []) out.push({ item: { label: f, band: 'for' }, w: 0.28, cover: 1, style: 'solid', alpha: 1, color: 'accent' });
  for (const it of items || []) { if ((forWhat || []).some((f) => lw(f) === lw(it.label))) continue; out.push({ item: it, w: it.status === 'verified' ? 0.25 : 0.21, cover: 1, style: 'solid', alpha: 1 }); }
  return out;
}
