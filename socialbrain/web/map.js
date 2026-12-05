// The map: where people are based, drawn at the middle of their city, never where they live.
// Your city sits at the centre. Connected people are dots you can open; people who are not yet
// connected are plain grey dots with no names. Drag to move, scroll or pinch to zoom.
import { html, useState, useEffect, useRef, get, useLoad } from "/lib.js";
import { PersonPanel } from "/pages-a.js";

const DEG = Math.PI / 180;
const NEAR_K = 45; // pixels per degree when zoomed in on your city
const SEA = "#eaf1f4", LAND = "#f3f0e8", COAST = "#cdc6b3";
const INK = { suggested: "#8d96a0", known: "#2f6f5e", waiting: "#c2572b", home: "#1d1d1f" };

// Mercator, in degrees (so one unit of latitude matches one unit of longitude at the equator).
const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * DEG) / 2)) / DEG;
const unmerc = (m) => (2 * Math.atan(Math.exp(m * DEG)) - Math.PI / 2) / DEG;
const project = (V, W, H, lon, lat) => [W / 2 + (lon - V.lon) * V.k, H / 2 + (merc(V.lat) - merc(lat)) * V.k];

// Land outline: Natural Earth 110m, public domain, bundled as TopoJSON and decoded here.
let landCache = null;
export async function loadLand() {
  if (landCache) return landCache;
  const topo = await (await fetch("/data/land-110m.json")).json();
  const [sx, sy] = topo.transform.scale;
  const [tx, ty] = topo.transform.translate;
  const arcs = topo.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; });
  });
  const ring = (idx) => idx.flatMap((i, n) => {
    const a = i >= 0 ? arcs[i] : arcs[~i].slice().reverse();
    return n === 0 ? a : a.slice(1);
  });
  const polys = topo.objects.land.geometries.flatMap((g) => (g.type === "MultiPolygon" ? g.arcs.flatMap((p) => p.map(ring)) : g.arcs.map(ring)));
  landCache = polys;
  return polys;
}

function drawLand(ctx, V, W, H, polys) {
  ctx.fillStyle = LAND;
  ctx.strokeStyle = COAST;
  ctx.lineWidth = 0.8;
  for (const poly of polys) {
    ctx.beginPath();
    let open = false;
    let prev = null;
    for (const [lon, lat] of poly) {
      // Break the outline where it wraps around the date line, so no streak crosses the map.
      if (prev && Math.abs(lon - prev[0]) > 180) open = false;
      const [x, y] = project(V, W, H, lon, lat);
      if (!open) { ctx.moveTo(x, y); open = true; } else ctx.lineTo(x, y);
      prev = [lon, lat];
    }
    ctx.fill();
    ctx.stroke();
  }
}

// People in the same city would sit on top of each other; spread them in a small ring around the centre.
function spread(points) {
  const seen = new Map();
  return points.map((p) => {
    const key = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
    const n = seen.get(key) || 0;
    seen.set(key, n + 1);
    const a = n * 2.4;
    const r = n ? 7 + 2.2 * Math.sqrt(n) : 0;
    return { ...p, ox: Math.cos(a) * r, oy: Math.sin(a) * r };
  });
}

function drawAll(canvas, V, size, polys, points, selId) {
  const dpr = window.devicePixelRatio || 1;
  const W = size.w;
  const H = size.h;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = SEA;
  ctx.fillRect(0, 0, W, H);
  if (polys) drawLand(ctx, V, W, H, polys);

  // Your own label is placed first, so names never cover it.
  const placed = [];
  const ordered = [...points.filter((p) => p.kind === "home"), ...points.filter((p) => p.kind !== "home")];
  for (const p of ordered) {
    const [x0, y0] = project(V, W, H, p.lon, p.lat);
    const x = x0 + p.ox;
    const y = y0 + p.oy;
    if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
    const isSel = p.id === selId;
    if (p.kind === "home") {
      ctx.beginPath(); ctx.arc(x, y, 13, 0, Math.PI * 2); ctx.fillStyle = "rgba(29,29,31,0.12)"; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fillStyle = INK.home; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
      ctx.font = "600 13px system-ui, sans-serif";
      const text = `You · ${p.label}`;
      const w = ctx.measureText(text).width;
      placed.push({ x: x + 12, y: y - 9, w, h: 16 });
      ctx.fillStyle = INK.home;
      ctx.fillText(text, x + 12, y + 4);
      continue;
    }
    const r = p.kind === "suggested" ? 3.5 : 5.5;
    if (p.kind === "waiting") {
      ctx.beginPath(); ctx.arc(x, y, 11, 0, Math.PI * 2); ctx.strokeStyle = INK.waiting; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, isSel ? r + 2 : r, 0, Math.PI * 2);
    ctx.fillStyle = INK[p.kind]; ctx.fill();
    if (p.kind === "known") {
      // Only write a name where it does not sit on top of another name.
      ctx.font = "12px system-ui, sans-serif";
      const w = ctx.measureText(p.name).width;
      const box = { x: x + 9, y: y - 8, w, h: 14 };
      if (!placed.some((b) => box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h)) {
        placed.push(box);
        ctx.fillStyle = "#1d1d1f";
        ctx.fillText(p.name, box.x, y + 4);
      }
    }
  }
}

export function MapPage() {
  const mine = useLoad(() => get("/map"));
  const matched = useLoad(() => get("/matches?k=30"));
  const [polys, setPolys] = useState(null);
  const [size, setSize] = useState({ w: 900, h: 600 });
  const [sel, setSel] = useState(null);
  const box = useRef(null);
  const canvas = useRef(null);
  const V = useRef(null);
  const drag = useRef(null);
  const sizeRef = useRef(size);
  const selRef = useRef(null);
  const pts = useRef([]);
  const polysRef = useRef(null);

  useEffect(() => { loadLand().then((p) => { polysRef.current = p; setPolys(p); }).catch(() => {}); }, []);

  // Everything the map can show, from your side only.
  const d = mine.data;
  const home = d && d.home && d.home.lat != null ? d.home : null;
  const list = [];
  const shown = new Set();
  if (home) list.push({ id: "me", kind: "home", name: "You", label: home.city, lat: home.lat, lon: home.lon });
  if (d) {
    for (const e of d.people || []) {
      const p = e.person;
      if (p.lat == null) continue;
      shown.add(p.id);
      list.push({ id: p.id, kind: "known", name: p.display_name, label: p.city, lat: p.lat, lon: p.lon, person: p });
    }
    for (const w of d.waiting || []) {
      const p = w.other;
      if (!p || p.lat == null || shown.has(p.id)) continue;
      shown.add(p.id);
      list.push({ id: p.id, kind: "waiting", name: p.display_name, label: p.city, lat: p.lat, lon: p.lon, person: p });
    }
  }
  if (matched.data && matched.data.matches) {
    for (const m of matched.data.matches) {
      const p = m.person;
      if (p.lat == null || shown.has(p.id)) continue;
      shown.add(p.id);
      list.push({ id: p.id, kind: "suggested", name: p.display_name, label: p.city, lat: p.lat, lon: p.lon });
    }
  }
  pts.current = spread(list);
  selRef.current = sel;

  // First view: your city, close up. The whole-map view is one button away.
  if (!V.current && home) V.current = { lon: home.lon, lat: home.lat, k: NEAR_K };
  if (!V.current && d) V.current = { lon: 0, lat: 15, k: size.w / 360 };

  const redraw = () => { if (canvas.current && V.current) drawAll(canvas.current, V.current, sizeRef.current, polysRef.current, pts.current, selRef.current); };

  useEffect(() => { redraw(); });

  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => {
      const w = Math.max(320, el.clientWidth);
      const h = Math.max(420, el.clientHeight);
      sizeRef.current = { w, h };
      setSize({ w, h });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return undefined;
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const hit = (x, y) => {
      let best = null;
      let bd = 12;
      for (const p of pts.current) {
        const [x0, y0] = project(V.current, sizeRef.current.w, sizeRef.current.h, p.lon, p.lat);
        const dist = Math.hypot(x0 + p.ox - x, y0 + p.oy - y);
        if (dist < bd) { bd = dist; best = p; }
      }
      return best;
    };
    const down = (e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; c.setPointerCapture(e.pointerId); };
    const move = (e) => {
      if (drag.current && V.current) {
        const dx = e.clientX - drag.current.x;
        const dy = e.clientY - drag.current.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) drag.current.moved = true;
        drag.current.x = e.clientX; drag.current.y = e.clientY;
        V.current = { ...V.current, lon: V.current.lon - dx / V.current.k, lat: unmerc(merc(V.current.lat) + dy / V.current.k) };
        redraw();
      } else {
        const [x, y] = pos(e);
        c.style.cursor = hit(x, y) ? "pointer" : "grab";
      }
    };
    const up = (e) => {
      const was = drag.current;
      drag.current = null;
      if (was && !was.moved) {
        const [x, y] = pos(e);
        const p = hit(x, y);
        setSel(p && p.kind !== "home" ? p.id : null);
        selRef.current = p && p.kind !== "home" ? p.id : null;
        redraw();
      }
    };
    const wheel = (e) => {
      if (!V.current) return;
      e.preventDefault();
      const [x, y] = pos(e);
      const { w, h } = sizeRef.current;
      const v = V.current;
      const under = [v.lon + (x - w / 2) / v.k, unmerc(merc(v.lat) - (y - h / 2) / v.k)];
      const minK = w / 360;
      const k = Math.max(minK, Math.min(600, v.k * Math.exp(-e.deltaY * 0.0015)));
      // keep the point under the cursor where it is
      const lon = under[0] - (x - w / 2) / k;
      const lat = unmerc(merc(under[1]) + (y - h / 2) / k);
      V.current = { lon, lat, k };
      redraw();
    };
    c.addEventListener("pointerdown", down);
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up);
    c.addEventListener("wheel", wheel, { passive: false });
    return () => {
      c.removeEventListener("pointerdown", down);
      c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up);
      c.removeEventListener("wheel", wheel);
    };
  }, []);

  const nearMe = () => { if (home) { V.current = { lon: home.lon, lat: home.lat, k: NEAR_K }; redraw(); } };
  const whole = () => { V.current = { lon: 0, lat: 15, k: sizeRef.current.w / 360 }; redraw(); };
  const chosen = sel && pts.current.find((p) => p.id === sel);
  const close = () => { setSel(null); selRef.current = null; redraw(); };

  return html`<div class="mapwrap" ref=${box}>
    <canvas ref=${canvas} class="mapcanvas" aria-label="Map of where people are based"></canvas>
    <div class="map-controls">
      <button class="small" onClick=${nearMe} disabled=${!home}>Near me</button>
      <button class="small" onClick=${whole}>Whole map</button>
    </div>
    <div class="map-legend muted"><small>Each dot is a city. Drag to move, scroll to zoom. Names appear only for people you are connected to.</small></div>
    ${chosen && chosen.kind !== "home" ? html`<div class="map-panel">
      ${chosen.kind === "known" ? html`<${PersonPanel} id=${chosen.id} onClose=${close} />`
        : html`<div class="card"><div class="row between"><b>${chosen.kind === "waiting" ? "Waiting for your answer" : "Someone in " + chosen.label}</b><button class="small" onClick=${close}>Close</button></div>
          <p class="muted" style="margin-bottom:0"><small>${chosen.kind === "waiting"
            ? html`Answer in <a href="#/introductions">Introductions</a>.`
            : "You are not connected yet. Their profile opens once you connect."}</small></p></div>`}
    </div>` : null}
  </div>`;
}
