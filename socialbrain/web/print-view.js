// The life print on screen: draws it, forms it, lets you point at any stroke, isolate a layer,
// and read what each stroke is. Data mapping from the API lives here too, so the engine
// (print.js) stays a pure drawing of items.
import { html, useEffect, useRef, useState, useMemo } from "/lib.js";
import { LifePrint, LAYERS, KIND, hash32 } from "/print.js";

const fold = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const SOURCE = { native: "you", github: "GitHub", spotify: "Spotify", linkedin: "LinkedIn", instagram: "Instagram", reddit: "Reddit", manual: "a file you imported", chat: "your chat", bio: "your own words" };
const DIM_LAYER = { skill: "skill", profession: "skill", project: "made", goal: "made", interest: "interest", music: "music", availability: "when", perk: "give" };
const LEVEL = { acquaintance: "We have met", friend: "Friend", close_friend: "Close friend", best_friend: "Best friend" };
const pretty = (s) => String(s || "").replace(/_/g, " ");

function describe(a) {
  const src = SOURCE[a.source] || pretty(a.source) || "you";
  if (a.visibility === "private") return "Only you see this. It is never shown to anyone.";
  if (a.status === "verified") return `Verified by ${src}.`;
  if (a.status === "inferred") return `A guess from ${src}. It counts for little until you confirm it.`;
  return a.source === "native" ? "You said this." : `From ${src}.`;
}

// Your own print, from /api/me (and /api/known for your people).
export function itemsFromMe(me, known = []) {
  const items = [];
  for (const it of me.intents || []) {
    if (!it.active) continue;
    items.push({ id: "intent:" + it.id, layer: "seeking", label: it.title.replace(/^Find /, ""), status: "need", weight: 1, detail: it.description || "Something you are looking for now." });
    for (const s of it.seeking || []) items.push({ id: `seek:${it.id}:${s.concept}`, layer: "seeking", label: s.label, status: "need", weight: 0.7, detail: `Part of: ${it.title.toLowerCase()}.` });
  }
  const best = {};
  const RANK = { verified: 3, user_provided: 2, inferred: 1 };
  for (const [dim, list] of Object.entries(me.attributes || {})) {
    if (!DIM_LAYER[dim]) continue; // personal choices are never drawn
    for (const a of list) {
      if (a.review === "pending") continue;
      const cur = best[a.concept];
      if (!cur) best[a.concept] = { ...a, sources: [a.source] };
      else { cur.sources.push(a.source); if ((RANK[a.status] || 0) > (RANK[cur.status] || 0)) Object.assign(cur, a, { sources: cur.sources }); }
    }
  }
  for (const a of Object.values(best)) {
    const more = a.sources.length > 1 ? ` Seen in ${a.sources.length} places.` : "";
    items.push({ id: "attr:" + a.concept, layer: DIM_LAYER[a.dimension], label: pretty(a.label), status: a.visibility === "private" ? "private" : a.status,
      weight: Math.min(1, (a.weight || 0.8) + 0.1 * (a.sources.length - 1)), detail: describe(a) + more, source: a.source, attributeId: a.id, media: a.media || [] });
  }
  for (const k of known) {
    const p = k.person;
    items.push({ id: "person:" + p.id, layer: "people", label: p.display_name, status: "user_provided", weight: k.your_level ? 0.6 + 0.4 * ["acquaintance", "friend", "close_friend", "best_friend"].indexOf(k.your_level) / 3 : 0.6,
      detail: [LEVEL[k.your_level] || "Connected", (k.how || []).join(", "), p.city].filter(Boolean).join(" · "), personId: p.id });
  }
  const u = me.user || {};
  if (u.city) items.push({ id: "city", layer: "when", label: u.city, status: "user_provided", weight: 1, detail: "Where you are based. Others only ever see the city." });
  if (u.email_verified) items.push({ id: "chk:email", layer: "checked", label: "Email confirmed", status: "verified", weight: 0.8, detail: "You confirmed your email address." });
  if (u.adult_confirmed) items.push({ id: "chk:adult", layer: "checked", label: "Adult, confirmed by you", status: "user_provided", weight: 0.8, detail: "You confirmed you are 18 or older." });
  if (((me.trust || {}).reasons || []).some((r) => /ties confirmed/.test(r.signal))) items.push({ id: "chk:ties", layer: "checked", label: "People who confirmed knowing you", status: "verified", weight: 0.8, detail: "People you know confirmed it from their side." });
  return items;
}

// Someone else's print, from /api/people/{id}: only what they shared with you.
export function itemsFromProfile(d, mine = []) {
  const mineSet = new Set(mine.map((i) => fold(i.label)));
  const items = [];
  for (const [dim, list] of Object.entries((d.profile || {}).items || {})) {
    const layer = DIM_LAYER[dim];
    if (!layer) continue;
    for (const a of list) {
      const shared = mineSet.has(fold(a.label));
      items.push({ id: `${dim}:${a.label}`, layer, label: pretty(a.label), status: a.status, weight: a.status === "verified" ? 1 : 0.8, shared,
        detail: (a.status === "verified" ? "Verified." : "They said this.") + (shared ? " You have this too." : ""), media: a.media || [] });
    }
  }
  for (const p of d.paths || []) for (const v of p.via || []) {
    if (!items.some((i) => i.id === "person:" + v.id)) items.push({ id: "person:" + v.id, layer: "people", label: v.display_name, status: "user_provided", weight: 0.8, shared: true, detail: `You both know ${v.display_name}.` });
  }
  if (d.person && d.person.city) items.push({ id: "city", layer: "when", label: d.person.city, status: "user_provided", weight: 1, detail: `Based in ${d.person.city}.` });
  return items;
}

export function kindFor(intents, seed) {
  const top = (intents || []).find((i) => i.active);
  return (top && KIND[top.kind]) || ["whorl", "loop", "arch"][seed % 3];
}

// ---- the component -----------------------------------------------------------------------------
export function PrintView({ items, seed, kind, viewer = "self", name, headline, undiscovered = 0, next, width = 340, height = 430, compact = false }) {
  const canvas = useRef(null), lp = useRef(null), anim = useRef(null), seen = useRef(null);
  const [hover, setHover] = useState(null);
  const [sel, setSel] = useState(null);
  const [layer, setLayer] = useState(null);
  const [tint, setTint] = useState(false);
  const layers = useMemo(() => LAYERS.filter((l) => viewer === "self" || items.some((i) => i.layer === l.id)), [items, viewer]);
  const layerIds = layers.map((l) => l.id);
  const sig = items.map((i) => i.id + "|" + i.status).join(",") + `|${seed}|${kind}|${width}`;
  const state = useRef({});
  const paint = () => lp.current && lp.current.draw(state.current);

  // build once per change of items; form the print: everything on first sight, then only what is new
  useEffect(() => {
    if (!canvas.current) return;
    lp.current = new LifePrint(canvas.current, { items, layers: layerIds, seed, kind, cssWidth: width, cssHeight: height, dpr: Math.min(2, window.devicePixelRatio || 1), showEmpty: viewer === "self", ink: getComputedStyle(document.documentElement).getPropertyValue("--print-ink").trim() || "#1d2129" });
    const before = seen.current;
    const fresh = new Set(before ? items.map((it, i) => (before.has(it.id) ? -1 : i)).filter((i) => i >= 0) : []);
    seen.current = new Set(items.map((i) => i.id));
    const reveal = new Float32Array(items.length).fill(1);
    const order = items.map((_, i) => i).filter((i) => !before || fresh.has(i));
    order.forEach((i) => { reveal[i] = 0; });
    const t0 = performance.now(), each = before ? 0 : Math.min(70, 1400 / Math.max(1, order.length));
    cancelAnimationFrame(anim.current);
    const step = (now) => {
      let done = true;
      order.forEach((i, n) => { const t = Math.min(1, Math.max(0, (now - t0 - n * each) / 520)); reveal[i] = 1 - (1 - t) * (1 - t); if (t < 1) done = false; });
      state.current = { ...state.current, reveal, fresh: now - t0 < 2600 ? fresh : null };
      paint();
      if (!done || (fresh.size && now - t0 < 2700)) anim.current = requestAnimationFrame(step);
      else { state.current = { ...state.current, reveal: null, fresh: null }; paint(); }
    };
    if (order.length) anim.current = requestAnimationFrame(step); else paint();
    if (fresh.size) setSel(order[order.length - 1]);
    return () => cancelAnimationFrame(anim.current);
  }, [sig]);

  useEffect(() => { state.current = { ...state.current, highlight: sel != null ? sel : hover, layer: layer, tint }; if (!anim.current || true) paint(); }, [hover, sel, layer, tint]);

  const where = (e) => { const r = canvas.current.getBoundingClientRect(); return lp.current ? lp.current.hit(e.clientX - r.left, e.clientY - r.top) : null; };
  const onMove = (e) => { const h = where(e); const it = h && h.item != null ? h.item : null; setHover(it); canvas.current.style.cursor = h && (h.item != null || h.layer != null || h.core) ? "pointer" : "default"; };
  const onClick = (e) => {
    const h = where(e);
    if (!h) { setSel(null); setLayer(null); return; }
    if (h.item != null) { setSel(h.item === sel ? null : h.item); return; }
    setSel(null);
    if (h.layer != null) setLayer(h.layer === layer ? null : h.layer);
    else if (h.core) setLayer(null);
  };
  const key = (e) => { // arrow keys walk the strokes, for keyboards and screen readers
    if (!items.length) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { setSel((s) => (s == null ? 0 : (s + 1) % items.length)); e.preventDefault(); }
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") { setSel((s) => (s == null ? items.length - 1 : (s - 1 + items.length) % items.length)); e.preventDefault(); }
    if (e.key === "Escape") { setSel(null); setLayer(null); }
  };

  const shown = sel != null ? sel : hover;
  const item = shown != null ? items[shown] : null;
  const L = (id) => LAYERS.find((l) => l.id === id) || { self: id, other: id };
  const lname = (id) => (viewer === "self" ? L(id).self : L(id).other);
  const count = (id) => items.filter((i) => i.layer === id).length;
  // Compact: just the print, with one line under it naming the stroke you are pointing at.
  if (compact) return html`<div class="lifeprint compact">
    <div class="lp-stage">
      <canvas ref=${canvas} style=${`width:${width}px;height:${height}px`} tabindex="0" role="img"
        aria-label=${`${viewer === "self" ? "Your" : (name || "Their") + "'s"} print: ${items.length} things. Use the arrow keys to go through them.`}
        onPointerMove=${onMove} onPointerLeave=${() => setHover(null)} onClick=${onClick} onKeyDown=${key} />
    </div>
    <div class="lp-caption" aria-live="polite">${item
      ? html`<span class="lp-cap-layer" style=${`color:${L(item.layer).tint}`}>${lname(item.layer)}</span><span class="lp-cap-label">${item.label}</span>${item.shared ? html`<span class="lp-cap-both">you both</span>` : null}`
      : layer != null ? html`<span class="lp-cap-label">${lname(layerIds[layer])}</span>`
      : html`<span class="lp-cap-hint">${viewer === "other" && undiscovered ? `${undiscovered} more to discover as you get closer` : "Touch a line to see what it is"}</span>`}</div>
  </div>`;
  return html`<div class="lifeprint">
    <div class="lp-stage">
      <canvas ref=${canvas} style=${`width:${width}px;height:${height}px`} tabindex="0" role="img"
        aria-label=${`${viewer === "self" ? "Your" : (name || "Their") + "'s"} print: ${items.length} things in ${layers.filter((l) => count(l.id)).length} layers. Use the arrow keys to go through them.`}
        onPointerMove=${onMove} onPointerLeave=${() => setHover(null)} onClick=${onClick} onKeyDown=${key} />
      ${viewer === "other" && undiscovered ? html`<div class="lp-more">${undiscovered} more thing${undiscovered === 1 ? "" : "s"} to discover${next ? html`<small>${next}</small>` : null}</div>` : null}
    </div>
    <div class="lp-side">
      <div class="lp-card" aria-live="polite">
        ${item ? html`
          <div class="lp-layer" style=${`color:${L(item.layer).tint}`}>${lname(item.layer)}</div>
          <div class="lp-label">${item.label}</div>
          ${item.shared ? html`<span class="tag ok">You both have this</span>` : null}
          ${item.status === "need" ? html`<span class="tag">Looking for this</span>` : null}
          <p>${item.detail}</p>
          ${(item.media || []).length ? html`<div class="lp-media">${item.media.map((m) => html`<img src=${m.url} alt=${m.alt || item.label} />`)}</div>` : null}`
        : layer != null ? html`<div class="lp-layer" style=${`color:${L(layerIds[layer]).tint}`}>Layer</div><div class="lp-label">${lname(layerIds[layer])}</div>
          <p>${count(layerIds[layer]) ? `${count(layerIds[layer])} thing${count(layerIds[layer]) === 1 ? "" : "s"} here. Point at a stroke to see what it is.` : viewer === "self" ? "Nothing here yet. Add something below and watch it appear." : "Nothing shared here yet."}</p>`
        : html`<div class="lp-label">${viewer === "self" ? "Your print" : name || "Their print"}</div>
          <p>${viewer === "self" ? "Every dark stroke is one thing in your life. The faint ridges are room to grow: the more you add, the more your print fills in." : `Every dark stroke is something ${name || "they"} shared with you. Strokes in colour are things you have in common. The more you get to know each other, the more of their print you see.`}</p>
          <p class="muted"><small>Point at a stroke to see what it is. Tap a ring to see that layer on its own.</small></p>`}
      </div>
      <div class="lp-layers" role="group" aria-label="Layers">
        ${layers.map((l, li) => html`<button class=${"lp-chip" + (layer === li ? " on" : "")} onClick=${() => { setSel(null); setLayer(layer === li ? null : li); }} aria-pressed=${layer === li}>
          <i style=${`background:${l.tint}`}></i>${viewer === "self" ? l.self : l.other}<b>${count(l.id)}</b></button>`)}
      </div>
      <label class="lp-toggle"><input type="checkbox" checked=${tint} onChange=${(e) => setTint(e.target.checked)} /> Colour each layer</label>
    </div>
  </div>`;
}
