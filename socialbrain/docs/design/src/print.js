// SocialBrain print: a fingerprint drawn from real profile data.
// Every ridge is one thing. Nothing here is decoration: see ridgesForMember / ridgesForPair.
(function (root) {
  function hash32(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function h2(ix, iy, s) {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(s, 2147483647)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, y, s) {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = h2(ix, iy, s), b = h2(ix + 1, iy, s), c = h2(ix, iy + 1, s), d = h2(ix + 1, iy + 1, s);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  // --- the field: where ridges run -------------------------------------------------------
  // kind: 'whorl' (rings round a core), 'loop' (hairpins leaving to one side), 'arch' (stacked bows)
  function makeField(kind, seed, centred) {
    const r = rng(seed);
    const tilt = centred ? (r() - 0.5) * 0.12 : (r() - 0.5) * 0.5, sx = 0.92 + r() * 0.16, sy = 1.12 + r() * 0.2;
    const cx = centred ? 0 : (r() - 0.5) * 0.12, cy = (kind === 'whorl' ? -0.2 : -0.08) + (r() - 0.5) * 0.1;
    const side = r() < 0.5 ? -1 : 1;
    const s1 = (seed % 9973) + 11, s2 = (seed % 7919) + 101;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const ex = side * 1.25, ey = 1.5;                      // loop: where the hairpin leaves
    return function (px, py, out) {
      // gentle warp so no two prints share a line
      const wx = px + 0.11 * (noise(px * 1.6 + 3.1, py * 1.6, s1) - 0.5) + 0.03 * (noise(px * 5, py * 5, s2) - 0.5);
      const wy = py + 0.11 * (noise(px * 1.6, py * 1.6 + 7.7, s2) - 0.5) + 0.03 * (noise(px * 5 + 9, py * 5, s1) - 0.5);
      let x = wx - cx, y = wy - cy, f, u;
      if (kind === 'whorl') {
        const rx = (x * ct - y * st) / sx, ry = (x * st + y * ct) / (sy * 1.12);
        const rr = Math.sqrt(rx * rx + ry * ry), g = -0.3 + 1.25 * y;      // below the core the ridges flatten
        const e = 0.09, hh = Math.max(0, Math.min(1, 0.5 + (rr - g) / (2 * e)));
        f = g + (rr - g) * hh + e * hh * (1 - hh);
        u = Math.atan2(ry, rx) / 6.2831853 + 0.5;
      } else if (kind === 'loop') {
        const dx = ex, dy = ey, L2 = dx * dx + dy * dy;
        let t = (x * dx + y * dy) / L2; const tc = Math.max(0, t);
        const qx = x - dx * tc, qy = y - dy * tc;
        f = Math.sqrt(qx * qx + qy * qy) * 1.08;
        u = t <= 0 ? Math.atan2(qy, qx) / 6.2831853 + 0.5 : 0.5 + (side * (qx * dy - qy * dx) > 0 ? 1 : -1) * (0.25 + t * 0.9);
      } else {
        const bow = 0.52 * Math.exp(-(x * x) / 0.26) * (1 - sstep(-1.0, 1.15, y));
        f = (0.97 - y - bow) * 0.55;
        if (f < 0) f = 9;
        u = x * 0.5 + 0.5;
      }
      out.f = f; out.u = u; out.x = x; out.y = y;
    };
  }
  // fingertip outline: 1 inside, 0 outside, soft
  function tip(px, py, seed) {
    const y = py + 0.02, w = y < 0 ? 0.86 : 0.86 - 0.05 * y * y, hgt = y < 0 ? 1.08 : 1.0;
    const d = Math.sqrt((px / w) * (px / w) + (y / hgt) * (y / hgt));
    return d + 0.07 * (noise(px * 2.3 + 5, py * 2.3, seed % 1000) - 0.5);
  }

  const GHOST = { w: 0.12, cover: 1, style: 'solid', alpha: 0.13, ghost: true };
  // --- draw ---------------------------------------------------------------------------
  // opts: {kind, seed, ridges:[{w, cover, style:'solid'|'broken'|'dots', color, alpha}], right:[...] (pair), seam, offset,
  //        ink:'#', accent:'#', R (px radius), cx, cy, total (ridges that fill a fingertip), grain, reveal (0..1), highlight:Set}
  function draw(ctx, o) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    const R = o.R, CX = o.cx, CY = o.cy, total = o.total || 30;
    const sp = 1.04 / total;
    const field = makeField(o.kind || 'whorl', o.seed, !!o.right || o.centred);
    const img = ctx.getImageData(0, 0, W, H), d = img.data;
    const out = { f: 0, u: 0, x: 0, y: 0 };
    const left = o.ridges, right = o.right || null;
    const inkC = hex(o.ink), accC = hex(o.accent);
    const aa = 0.9 / (sp * R);
    const x0 = Math.max(0, Math.floor(CX - R * 1.05)), x1 = Math.min(W, Math.ceil(CX + R * 1.05));
    const y0 = Math.max(0, Math.floor(CY - R * 1.25)), y1 = Math.min(H, Math.ceil(CY + R * 1.2));
    const seam = o.seam || 0, off = (o.offset || 0) * sp, grain = o.grain == null ? 0.5 : o.grain;
    const sN = (o.seed % 6007) + 7;
    const reveal = o.reveal == null ? 1 : o.reveal;
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const nx = (px - CX) / R, ny = (py - CY) / R;
        const m = tip(nx, ny, o.seed);
        if (m > 1.02) continue;
        let list = left;
        if (right && nx > 0) list = right;
        field(nx, ny, out);
        const s = out.f / sp, k = Math.floor(s);
        if (k < 0 || k >= Math.max(list.length, o.ghost || o.ghostAll ? (o.ghostTo || total - 2) : 0)) continue;
        let rd = list[k];
        if (right && rd && rd.span && (nx < rd.span[0] || nx > rd.span[1])) rd = null;
        if (right && !rd) { const ot = (list === left ? right : left)[k]; if (ot && ot.reach && (nx > -ot.reach && nx < ot.reach)) rd = ot; }
        if (!rd && o.ghost && right && nx > seam) rd = GHOST;
        if (!rd && o.ghostAll) rd = GHOST;
        if (!rd || rd.cover <= 0) continue;
        if (right && Math.abs(nx) < seam && !rd.bridge && !rd.reach) continue;
        if (reveal < 1 && (k + 0.5) / list.length > reveal) continue;
        const t = s - k;
        const wob = 1 + 0.22 * (noise(nx * 9, ny * 9, sN + k) - 0.5);
        const hw = rd.w * wob;
        let a = 1 - sstep(hw - aa, hw + aa, Math.abs(t - 0.5));
        if (a <= 0) continue;
        // breaks along the ridge: the share of ink is the value it carries
        const circ = Math.max(8, Math.round((k + 1.2) * sp * R * 6.28 / (R * (rd.style === 'dots' ? 0.0075 : rd.dash || 0.05))));
        const cu = out.u * circ, ci = Math.floor(cu), cf = cu - ci;
        if (rd.style === 'dots') {
          const dd = Math.abs(cf - 0.5); a *= 1 - sstep(0.2, 0.3, dd);
        } else if (rd.cover < 0.995) {
          const on = h2(ci, k * 31 + 5, sN) < rd.cover ? 1 : 0;
          const onL = h2(ci - 1, k * 31 + 5, sN) < rd.cover ? 1 : 0, onR = h2(ci + 1, k * 31 + 5, sN) < rd.cover ? 1 : 0;
          const e = 0.16;
          let g = on;
          if (on && !onL) g *= sstep(0, e, cf);
          if (on && !onR) g *= 1 - sstep(1 - e, 1, cf);
          a *= g;
        }
        if (a <= 0) continue;
        // pressure and grain: a print is never even
        const edge = 1 - sstep(0.86, 1.0, m);
        let ink = edge * (rd.alpha == null ? 1 : rd.alpha);
        if (grain > 0) {
          ink *= 1 - grain * 0.55 * sstep(0.45, 0.9, noise(nx * 3.1, ny * 3.1, sN + 91));
          ink *= 1 - grain * 0.5 * sstep(0.62, 0.8, noise(px * 0.55, py * 0.55, sN + 17));
        }
        a *= ink;
        const c = rd.color === 'accent' ? accC : rd.color ? hex(rd.color) : inkC;
        const i = (py * W + px) * 4, ia = d[i + 3] / 255, na = a + ia * (1 - a);
        if (na <= 0) continue;
        d[i] = (c[0] * a + d[i] * ia * (1 - a)) / na; d[i + 1] = (c[1] * a + d[i + 1] * ia * (1 - a)) / na;
        d[i + 2] = (c[2] * a + d[i + 2] * ia * (1 - a)) / na; d[i + 3] = na * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // where ridge k sits along a ray from the core (for labels)
  // where ridge k crosses the vertical line at nx (print units); first hit from the top unless fromBottom
  function locate(o, k, nx, fromBottom) {
    const total = o.total || 30, sp = 1.04 / total, field = makeField(o.kind || 'whorl', o.seed, !!o.right || o.centred), out = {};
    for (let i = 0; i < 1300; i++) {
      const ny = fromBottom ? 1.2 - i * 0.002 : -1.3 + i * 0.002;
      if (tip(nx, ny, o.seed) > 0.97) continue;
      field(nx, ny, out);
      const s = out.f / sp;
      if (Math.floor(s) === k && Math.abs(s - k - 0.5) < 0.2) return [o.cx + nx * o.R, o.cy + ny * o.R];
    }
    return null;
  }

  // --- meaning: profile -> ridges -------------------------------------------------------
  const BANDS = [
    ['seeking', 'What you are looking for'],
    ['skill', 'What you can do'],
    ['made', 'What you have made'],
    ['interest', 'What you love'],
    ['music', 'What you listen to'],
    ['when', 'Where and when'],
    ['give', 'What you offer back'],
    ['checked', 'Checked'],
  ];
  const RANK = { verified: 3, user_provided: 2, inferred: 1 };
  function ridgesForMember(me, opts) {
    opts = opts || {};
    const viewer = opts.viewer || 'self';            // 'self' sees private and unconfirmed ridges
    const items = [];
    const push = (band, label, o) => items.push(Object.assign({ band, label }, o));
    for (const it of me.intents || []) {
      if (!it.active) continue;
      push('seeking', it.title.replace(/^Find /, ''), { status: 'need', weight: 1, heavy: true });
      for (const s of it.seeking || []) push('seeking', s.label, { status: 'need', weight: 0.7 });
    }
    const byConcept = {};
    for (const dim of Object.keys(me.attributes || {})) for (const a of me.attributes[dim]) {
      const cur = byConcept[a.concept];
      if (!cur || RANK[a.status] > RANK[cur.status]) byConcept[a.concept] = Object.assign({}, a, { sources: (cur ? cur.sources : 0) + 1 });
      else cur.sources += 1;
    }
    const map = { skill: 'skill', profession: 'skill', project: 'made', goal: 'made', interest: 'interest', music: 'music', availability: 'when', perk: 'give' };
    for (const a of Object.values(byConcept)) {
      const band = map[a.dimension]; if (!band) continue;
      const priv = a.visibility === 'private', unconf = a.status === 'inferred';
      if (viewer !== 'self' && (priv || unconf || a.visibility !== 'shareable')) continue;
      push(band, a.label, { status: priv ? 'private' : a.status, weight: a.weight, sources: a.sources, source: a.source, dim: a.dimension });
    }
    if (me.user && me.user.city) push('when', me.user.city, { status: 'user_provided', weight: 1, city: true });
    const t = me.trust || { reasons: [] };
    if (me.user && me.user.email_verified) push('checked', 'email confirmed', { status: 'verified', weight: 0.8 });
    if (me.user && me.user.adult_confirmed) push('checked', 'adult, confirmed by you', { status: 'user_provided', weight: 0.8 });
    if ((t.reasons || []).some((r) => /ties confirmed/.test(r.signal))) push('checked', 'people who confirmed knowing you', { status: 'verified', weight: 0.8 });
    push('checked', 'identity check', { status: me.user && me.user.verification === 'verified' ? 'verified' : 'missing', weight: 1 });
    const order = BANDS.map((b) => b[0]);
    items.sort((a, b) => order.indexOf(a.band) - order.indexOf(b.band) || (b.weight || 0) - (a.weight || 0));
    return items.map((it) => {
      const st = it.status;
      const r = { item: it, w: 0.17 + 0.08 * Math.min(1, it.weight || 1), cover: 1, style: 'solid', alpha: 1 };
      if (st === 'need') { r.color = 'accent'; r.w = it.heavy ? 0.3 : 0.22; }
      else if (st === 'verified') { r.w += 0.045; }
      else if (st === 'inferred') { r.cover = 0.66; r.style = 'broken'; r.alpha = 0.85; r.dash = 0.04; }
      else if (st === 'private') { r.style = 'dots'; r.alpha = 0.8; r.w = 0.17; }
      else if (st === 'missing') { r.cover = 0.2; r.style = 'broken'; r.alpha = 0.5; r.dash = 0.02; r.w = 0.14; }
      return r;
    });
  }

  // a match -> two half prints on one field. Left is you, right is as much of them as you
  // have been shown. A line that runs across the seam is a reason the engine found.
  const KIND = { cofounder: 'whorl', collaborator: 'whorl', hire: 'whorl', job: 'whorl', investor: 'whorl', cocreator: 'whorl',
    mentor: 'loop', mentee: 'loop', study_partner: 'loop', advice: 'loop', friend: 'arch', activity_partner: 'arch', music_friend: 'arch' };
  const low = (s) => String(s || '').toLowerCase();
  function pairLayout(meRidges, pair) {
    const L = meRidges.map((r) => Object.assign({}, r, { color: null, alpha: (r.alpha == null ? 1 : r.alpha) * 0.92, w: Math.min(r.w, 0.25) }));
    const Rr = new Array(L.length).fill(null), marks = [], used = new Set();
    const find = (label, band) => L.findIndex((r, i) => !used.has(i) && r.item && low(r.item.label) === low(label) && (!band || r.item.band === band));
    const cross = (k, text, exact, theirs) => {
      used.add(k);
      const st = { color: 'accent', bridge: true, cover: exact === false ? 0.62 : 1, style: exact === false ? 'broken' : 'solid', dash: 0.05, w: 0.27, alpha: 1 };
      L[k] = Object.assign({}, L[k], st); Rr[k] = Object.assign({ item: { label: theirs } }, st);
      marks.push({ k, text, cross: true, exact: exact !== false });
    };
    for (const ln of pair.links || []) {
      let k = find(ln.yours, ln.band); if (k < 0) k = find(ln.yours);
      if (k >= 0) cross(k, ln.text, ln.exact, ln.theirs);
    }
    for (const lab of pair.show || []) {      // yours, not theirs: it reaches a little way into their half
      const k = find(lab); if (k < 0) continue;
      used.add(k); L[k] = Object.assign({}, L[k], { color: 'accent', reach: 0.2, w: 0.24 }); marks.push({ k, text: lab, show: true });
    }
    let free = 0;
    const place = (r) => { while (free < Rr.length && (Rr[free] || used.has(free))) free++; if (free >= Rr.length) { Rr.push(null); L.push(null); } Rr[free] = r; return free; };
    for (const n of pair.fresh || []) {      // theirs, not yours: it reaches a little way into your half
      const k = place({ item: { label: n.label }, color: n.lead ? 'accent' : null, w: 0.22, cover: 1, style: 'solid', alpha: 1, reach: n.lead ? 0.2 : 0 });
      marks.push({ k, text: n.text, fresh: true, lead: n.lead });
    }
    for (const it of pair.items || []) {
      if (Rr.some((r) => r && r.item && low(r.item.label) === low(it.label))) continue;
      place({ item: it, w: 0.2, cover: it.status === 'inferred' ? 0.66 : 1, style: 'solid', alpha: 0.92 });
    }
    for (const c of pair.outer || []) {       // things neither print holds alone: distance, people you both know
      const st = { color: 'accent', bridge: true, cover: 1, style: 'solid', w: 0.25, alpha: 1, item: { label: c.text } };
      L.push(st); Rr.push(st); marks.push({ k: L.length - 1, text: c.text, cross: true, exact: true });
    }
    return { left: L, right: Rr, marks, crossing: marks.filter((m) => m.cross).length };
  }

  root.SBPrint = { draw, locate, ridgesForMember, pairLayout, BANDS, KIND, hash32, rng, noise };
})(typeof window !== 'undefined' ? window : globalThis);
