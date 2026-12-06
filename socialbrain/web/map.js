// The map, the home screen. A real, smooth map (MapLibre) drawn from data shipped with the app, so it
// needs no tile server: a soft paper-and-sky world with country, state and city names.
//
// What it shows is the idea of SocialBrain:
//   * You are at the middle, in your city, with your circle orbiting you.
//   * Coloured arcs run from you to the cities where your people are. Thicker means closer.
//   * Amber dashes are introductions travelling toward you, waiting for your answer.
//   * Plain dots are people you could meet. No names, no faces until you are introduced.
// Everyone sits at the middle of their city, never where they live, and the map will not zoom in
// past city level.
import { html, useState, useEffect, useRef, get, useLoad } from "/lib.js";
import { Icon, sheet, hueOf, initials } from "/ui.js";

const MAX_ZOOM = 9.4; // about a city across; nothing on this map is more exact than that
const NEAR_KM = 220;
const CLUSTER_PX = 54;
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const LEVEL_W = { best_friend: 4.5, close_friend: 3.8, family: 3.8, close: 3.6, friend: 3, colleague: 2.6, acquaintance: 2.2 };
const DEG = Math.PI / 180;

// ---- loading -----------------------------------------------------------------------------------
let engine = null;
function loadEngine() {
  if (window.maplibregl) return Promise.resolve(window.maplibregl);
  engine = engine || new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "/vendor/maplibre/maplibre-gl.css";
    document.head.appendChild(css);
    const s = document.createElement("script");
    s.src = "/vendor/maplibre/maplibre-gl.js";
    s.onload = () => resolve(window.maplibregl);
    s.onerror = () => { engine = null; reject(new Error("The map engine did not load.")); };
    document.head.appendChild(s);
  });
  return engine;
}
let base = null;
const loadBase = () => (base = base || Promise.all([fetch("/data/basemap.json").then((r) => r.json()), fetch("/data/labels.json").then((r) => r.json())]));

// ---- small geometry ----------------------------------------------------------------------------
const km = (a, b) => {
  const s = Math.sin(((b.lat - a.lat) * DEG) / 2) ** 2 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * Math.sin(((b.lon - a.lon) * DEG) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
};
const angle = (a, b) => km(a, b) / 111.2; // degrees of arc between two points
// A gentle arc from a to b: the great circle, lifted a little to one side so short hops curve too.
function arc(a, b, n = 64) {
  const [l1, p1, l2, p2] = [a.lon * DEG, a.lat * DEG, b.lon * DEG, b.lat * DEG];
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let lon, lat;
    if (d < 1e-6) { lon = a.lon; lat = a.lat; } else {
      const A = Math.sin((1 - t) * d) / Math.sin(d), B = Math.sin(t * d) / Math.sin(d);
      const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
      const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
      const z = A * Math.sin(p1) + B * Math.sin(p2);
      lat = Math.atan2(z, Math.hypot(x, y)) / DEG;
      lon = Math.atan2(y, x) / DEG;
    }
    const lift = Math.sin(Math.PI * t) * Math.min(0.22, 0.08 + 0.4 / (1 + d / DEG / 3)) * (d / DEG);
    const dx = b.lon - a.lon, dy = b.lat - a.lat, len = Math.hypot(dx, dy) || 1;
    pts.push([lon + (-dy / len) * lift * 0.6, lat + (dx / len) * lift * 0.6]);
  }
  for (let i = 1; i < pts.length; i++) { // keep the line continuous across the date line
    while (pts[i][0] - pts[i - 1][0] > 180) pts[i][0] -= 360;
    while (pts[i][0] - pts[i - 1][0] < -180) pts[i][0] += 360;
  }
  return pts;
}
// Spread the people you could meet in a small ring around their city's middle, so three people
// read as three dots. Purely visual, and never more than a few km from the city centre.
function jitter(id, lat, lon, i) {
  let h = 0;
  for (const c of String(id)) h = (h * 33 + c.charCodeAt(0)) >>> 0;
  const a = (h % 360) * DEG + i * 2.4;
  const r = 0.035 + ((h >> 9) % 100) / 2500;
  return [lon + (Math.cos(a) * r) / Math.cos(lat * DEG), lat + Math.sin(a) * r];
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const faceHTML = (name, size, cls = "") => {
  const h = hueOf(name);
  return `<span class="mface ${cls}" style="width:${size}px;height:${size}px"><span style="background:linear-gradient(135deg,hsl(${h} 78% 66%),hsl(${(h + 40) % 360} 70% 52%));font-size:${Math.round(size * 0.36)}px">${esc(initials(name))}</span></span>`;
};
const PASTELS = ["#fbf5ea", "#f4f0fb", "#edf6ef", "#fdf0ea", "#eef3fb", "#f8f6e6"];

// ---- who goes where ----------------------------------------------------------------------------
function buildGroups(map, matches) {
  const groups = new Map();
  const group = (lat, lon, city) => {
    const k = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    if (!groups.has(k)) groups.set(k, { key: k, lat, lon, title: city, people: [], isHome: false, w: 0 });
    return groups.get(k);
  };
  const home = map && map.home && map.home.lat != null ? map.home : null;
  if (home) group(home.lat, home.lon, home.city).isHome = true;
  const seen = new Set();
  const add = (p, kind, level) => {
    if (!p || p.lat == null || seen.has(p.id)) return;
    seen.add(p.id);
    const g = group(p.lat, p.lon, p.city);
    g.people.push({ id: p.id, name: p.display_name, headline: p.headline, kind });
    if (kind === "known") g.w = Math.max(g.w, LEVEL_W[level] || 2.4);
  };
  if (map) {
    for (const e of map.people || []) add(e.person, "known", e.your_level);
    for (const w of map.waiting || []) add(w.other, "waiting");
  }
  for (const m of (matches && matches.matches) || []) add(m.person, "suggested");
  return { home, groups: [...groups.values()] };
}

function styleFor(b) {
  const land = { ...b.land, features: b.land.features.map((f) => { let h = 0; for (const c of f.properties.n) h = (h * 31 + c.charCodeAt(0)) >>> 0; return { ...f, properties: { ...f.properties, c: h % PASTELS.length } }; }) };
  const empty = { type: "FeatureCollection", features: [] };
  return {
    version: 8,
    projection: { type: "globe" },
    sky: { "sky-color": "#dcebfb", "horizon-color": "#ffffff", "fog-color": "#ffffff", "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.9,
      "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 4, 0.8, 6, 0] },
    sources: {
      land: { type: "geojson", data: land },
      borders: { type: "geojson", data: { type: "Feature", properties: {}, geometry: b.borders } },
      states: { type: "geojson", data: { type: "Feature", properties: {}, geometry: b.states } },
      glow: { type: "geojson", data: empty },
      others: { type: "geojson", data: empty },
      arcs: { type: "geojson", data: empty, lineMetrics: true },
      waits: { type: "geojson", data: empty, lineMetrics: true },
      pulses: { type: "geojson", data: empty },
    },
    layers: [
      { id: "sea", type: "background", paint: { "background-color": "#cfe6f6" } },
      { id: "land", type: "fill", source: "land", paint: { "fill-color": ["match", ["get", "c"], ...PASTELS.flatMap((c, i) => [i, c]), PASTELS[0]] } },
      { id: "coast", type: "line", source: "land", paint: { "line-color": "#a9cde6", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.6, 8, 2] } },
      { id: "states", type: "line", source: "states", minzoom: 2.6, paint: { "line-color": "#d8cdbb", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.6, 9, 1.4], "line-dasharray": [3, 2] } },
      { id: "borders", type: "line", source: "borders", paint: { "line-color": "#c9bba5", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 6, 1.4] } },
      { id: "glow", type: "circle", source: "glow", paint: { "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 1, 26, 6, 120, 10, 420], "circle-color": "#8a6cff", "circle-opacity": 0.13, "circle-blur": 1, "circle-pitch-alignment": "map" } },
      { id: "others-halo", type: "circle", source: "others", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 7, 10, 13], "circle-color": "#7b6fd6", "circle-opacity": 0.14 } },
      { id: "others", type: "circle", source: "others", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 3.2, 10, 6], "circle-color": "#7b6fd6", "circle-stroke-color": "#ffffff", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 2, 1, 10, 2] } },
      { id: "waits", type: "line", source: "waits", layout: { "line-cap": "round" }, paint: { "line-width": 2.4, "line-dasharray": [0.1, 2.2], "line-gradient": ["interpolate", ["linear"], ["line-progress"], 0, "rgba(245,165,36,.25)", 1, "#f5a524"] } },
      { id: "arcs-halo", type: "line", source: "arcs", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": ["+", ["get", "w"], 5], "line-opacity": 0.75 } },
      { id: "arcs", type: "line", source: "arcs", layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-width": ["get", "w"], "line-gradient": ["interpolate", ["linear"], ["line-progress"], 0, "#7a5cff", 0.55, "#e9559b", 1, "#ff9d45"] } },
      { id: "pulses", type: "circle", source: "pulses", paint: { "circle-radius": ["get", "r"], "circle-color": ["get", "c"], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } },
    ],
  };
}

// ---- the labels and faces, drawn as light HTML on top of the map --------------------------------
function makeOverlay(map, root, labels) {
  const pool = new Map(); // key -> { el, lon, lat, kind }
  let wanted = [];
  let marks = [];
  let groups = [];
  let homeGroup = null;
  let lastLayout = 0;

  // How visible a point is: fades out toward the far side of the globe, and is hidden well
  // outside the view when zoomed in (the globe would otherwise place it somewhere odd).
  const occl = (lon, lat) => {
    const c = map.getCenter();
    const d = angle({ lat: c.lat, lon: c.lng }, { lat, lon });
    const z = map.getZoom();
    const edge = z < 3 ? 82 : Math.max(8, 82 / Math.pow(1.7, z - 3));
    return Math.max(0, Math.min(1, (edge - d) / (edge * 0.12)));
  };
  const box = (x, y, w, h) => ({ x0: x - w / 2, x1: x + w / 2, y0: y - h / 2, y1: y + h / 2 });
  const hits = (a, list) => list.some((b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0);

  function cluster() {
    const W = root.clientWidth, H = root.clientHeight;
    const items = groups.filter((g) => g.isHome || g.people.some((p) => p.kind !== "suggested")).map((g) => {
      const p = map.project([g.lon, g.lat]);
      return { g, x: p.x, y: p.y, o: occl(g.lon, g.lat) };
    }).filter((it) => it.o > 0 && it.x > -80 && it.y > -80 && it.x < W + 80 && it.y < H + 80);
    const weight = (it) => (it.g.isHome ? 1e6 : 0) + it.g.people.filter((p) => p.kind !== "suggested").length;
    items.sort((a, b) => weight(b) - weight(a));
    const out = [];
    for (const it of items) {
      const c = out.find((c) => Math.hypot(c.x - it.x, c.y - it.y) < (c.home ? CLUSTER_PX * 1.5 : CLUSTER_PX));
      if (c) c.groups.push(it.g); else out.push({ x: it.x, y: it.y, groups: [it.g], home: it.g.isHome, lon: it.g.lon, lat: it.g.lat });
    }
    for (const c of out) {
      c.people = c.groups.flatMap((g) => g.people);
      c.mine = c.people.filter((p) => p.kind === "known");
      c.waiting = c.people.filter((p) => p.kind === "waiting");
      c.title = c.groups.length === 1 ? c.groups[0].title : `${c.groups[0].title} and nearby`;
      c.key = "m:" + c.groups.map((g) => g.key).sort().join("|") + ":" + c.people.length;
    }
    return out;
  }

  function markEl(c) {
    const el = document.createElement("button");
    el.type = "button";
    if (c.home) {
      const circle = c.mine.slice(0, 8);
      const n = circle.length;
      el.className = "mk mk-home" + (n ? "" : " solo");
      el.setAttribute("aria-label", `You, in ${c.groups[0].title}${c.mine.length ? `, with ${c.mine.length} of your people nearby` : ""}`);
      el.innerHTML = `<span class="mk-ring"></span><span class="mk-ring r2"></span>
        ${n ? `<span class="orbit" style="--r:${n > 5 ? 50 : 44}px">${circle.map((p, i) => `<span class="orb-slot" style="--a:${(360 / n) * i}deg">${faceHTML(p.name, 30)}</span>`).join("")}</span>` : ""}
        <span class="mk-you">You</span>
        <span class="mk-name">${esc(c.groups[0].title)}${c.mine.length > 8 ? ` · +${c.mine.length - 8}` : ""}</span>`;
    } else {
      const shown = [...c.waiting, ...c.mine].slice(0, 3);
      const more = c.waiting.length + c.mine.length - shown.length;
      el.className = "mk mk-city" + (c.waiting.length ? " has-wait" : "");
      el.setAttribute("aria-label", `${c.title}: ${c.mine.length} of your people${c.waiting.length ? `, ${c.waiting.length} waiting for you` : ""}`);
      el.innerHTML = `<span class="mk-stack">${shown.map((p) => faceHTML(p.name, 38, p.kind === "waiting" ? "wait" : "")).join("")}${more > 0 ? `<span class="mk-more">+${more}</span>` : ""}</span>
        <span class="mk-name">${esc(c.title)}</span>`;
    }
    el.addEventListener("click", (e) => { e.stopPropagation(); tapMark(c); });
    return el;
  }

  function tapMark(c) {
    if (c.groups.length > 1 && map.getZoom() < MAX_ZOOM - 1.5) {
      const b = new window.maplibregl.LngLatBounds();
      c.groups.forEach((g) => b.extend([g.lon, g.lat]));
      map.fitBounds(b, { padding: pad(), maxZoom: Math.min(MAX_ZOOM, map.getZoom() + 3), duration: REDUCED ? 0 : 900 });
      return;
    }
    const mine = [...c.mine, ...c.waiting];
    if (mine.length === 1 && !c.home) {
      if (mine[0].kind === "waiting") location.hash = "#/activity"; else sheet.person(mine[0].id);
      return;
    }
    if (c.home && !c.people.length) return;
    sheet.place({ title: c.title, people: c.people });
  }

  function layout() {
    lastLayout = performance.now();
    const z = map.getZoom();
    const W = root.clientWidth, H = root.clientHeight;
    const taken = [];
    // faces first: they matter most
    const next = cluster();
    const keep = new Set();
    for (const c of next) {
      let m = marks.find((x) => x.key === c.key);
      if (!m) { m = { ...c, el: markEl(c) }; root.appendChild(m.el); }
      else Object.assign(m, { x: c.x, y: c.y });
      keep.add(m);
      taken.push(c.home ? box(c.x, c.y + 6, 150, 150) : box(c.x, c.y + 8, 110, 74));
    }
    for (const m of marks) if (!keep.has(m)) m.el.remove();
    marks = [...keep];
    // then names: countries, states, then cities by size
    const cand = [];
    if (z < 5.6) {
      const lim = z < 1.4 ? 14 : z < 2.1 ? 34 : z < 2.9 ? 70 : z < 3.8 ? 130 : 999;
      for (const [n, lon, lat, rank] of labels.countries) if (rank < lim) cand.push({ k: "c:" + n, n, lon, lat, cls: "ml-country", fs: z < 2 ? 11 : 12.5 });
    }
    if (z >= 3.4 && z < 7.4) for (const [n, lon, lat] of labels.states) cand.push({ k: "s:" + n, n, lon, lat, cls: "ml-state", fs: 11.5 });
    const minPop = z < 2.6 ? Infinity : z < 3.6 ? 7e6 : z < 4.6 ? 2.6e6 : z < 5.6 ? 9e5 : z < 6.6 ? 3.2e5 : z < 7.6 ? 1.3e5 : 0;
    const bb = map.getBounds();
    const [w0, s0, e0, n0] = [bb.getWest(), bb.getSouth(), bb.getEast(), bb.getNorth()];
    const inView = (lon, lat) => z < 4 || (lat >= s0 - 1 && lat <= n0 + 1 && lon >= w0 - 1 && lon <= e0 + 1);
    for (const [n, lon, lat, pop] of labels.cities) {
      if (pop < minPop) break;
      if (!inView(lon, lat)) continue;
      cand.push({ k: "t:" + n + lon, n, lon, lat, cls: "ml-city" + (pop > 2e6 ? " big" : ""), fs: pop > 2e6 ? 13.5 : 12.5, dot: true });
    }
    const show = [];
    let cityCount = 0;
    for (const c of cand) {
      const o = occl(c.lon, c.lat);
      if (o <= 0.05) continue;
      const p = map.project([c.lon, c.lat]);
      if (p.x < -40 || p.y < -20 || p.x > W + 40 || p.y > H + 20) continue;
      const w = c.n.length * c.fs * (c.cls === "ml-country" ? 0.72 : 0.58) + (c.dot ? 16 : 10);
      const b = box(p.x + (c.dot ? 6 : 0), p.y, w, c.fs + 8);
      if (hits(b, taken)) continue;
      if (c.dot && ++cityCount > 36) continue;
      taken.push(b);
      show.push(c);
    }
    const live = new Set(show.map((c) => c.k));
    for (const [k, l] of pool) if (!live.has(k)) { l.el.remove(); pool.delete(k); }
    for (const c of show) {
      if (pool.has(c.k)) continue;
      const el = document.createElement("span");
      el.className = "ml " + c.cls;
      el.textContent = c.n;
      root.prepend(el);
      pool.set(c.k, { el, lon: c.lon, lat: c.lat });
    }
    wanted = show;
    place();
  }

  function place() {
    for (const l of pool.values()) {
      const p = map.project([l.lon, l.lat]);
      l.el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
      l.el.style.opacity = occl(l.lon, l.lat);
    }
    for (const m of marks) {
      const p = map.project([m.lon, m.lat]);
      m.el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
      m.el.style.opacity = occl(m.lon, m.lat);
    }
  }

  const pad = () => {
    const narrow = root.clientWidth < 700;
    return { top: narrow ? 130 : 110, bottom: narrow ? 170 : 90, left: narrow ? 40 : 80, right: narrow ? 70 : 100 };
  };
  map.on("move", () => { if (performance.now() - lastLayout > 140) layout(); else place(); });
  map.on("moveend", layout);
  map.on("resize", layout);
  return {
    setGroups(g, h) { groups = g; homeGroup = h; for (const m of marks) m.el.remove(); marks = []; layout(); },
    layout, pad, get wanted() { return wanted; }, get home() { return homeGroup; },
  };
}

// ---- the screen --------------------------------------------------------------------------------
export function MapPage() {
  const mine = useLoad(() => get("/map"));
  const matched = useLoad(() => get("/matches?k=30"));
  const box = useRef(null);
  const gl = useRef(null);
  const over = useRef(null);
  const M = useRef(null); // { map, overlay }
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState("");
  const [far, setFar] = useState(true);
  const built = buildGroups(mine.data, matched.data);
  const home = built.home;

  // start the engine once
  useEffect(() => {
    let dead = false;
    let raf = 0;
    Promise.all([loadEngine(), loadBase()]).then(([ml, [b, labels]]) => {
      if (dead || !gl.current) return;
      const map = new ml.Map({
        container: gl.current, style: styleFor(b), center: [-100, 30], zoom: 1.1, minZoom: 0.6, maxZoom: MAX_ZOOM,
        renderWorldCopies: false, dragRotate: false, pitchWithRotate: false, attributionControl: false, fadeDuration: 0,
      });
      map.touchZoomRotate.disableRotation();
      map.keyboard.disableRotation();
      map.addControl(new ml.AttributionControl({ compact: true, customAttribution: "Natural Earth · GeoNames" }), "bottom-right");
      const overlay = makeOverlay(map, over.current, labels);
      M.current = { map, overlay, arcs: [] };
      map.on("zoom", () => setFar(map.getZoom() < 4));
      map.on("click", "others", (e) => { const f = e.features && e.features[0]; if (f) sheet.person(f.properties.id, { anon: true }); });
      map.on("mouseenter", "others", () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "others", () => { map.getCanvas().style.cursor = ""; });
      map.on("load", () => { if (!dead) setReady(true); });
      // the travelling lights on each arc
      const tick = (t) => {
        const m = M.current;
        if (m && m.arcs.length && map.isStyleLoaded()) {
          const feats = m.arcs.map((a, i) => {
            const u = ((t / (a.wait ? 2600 : 3400) + i * 0.37) % 1);
            const s = a.wait ? 1 - u : u;
            const p = a.pts[Math.min(a.pts.length - 1, Math.floor(s * (a.pts.length - 1)))];
            return { type: "Feature", properties: { r: a.wait ? 4 : 3 + a.w * 0.5, c: a.wait ? "#f5a524" : "#e9559b" }, geometry: { type: "Point", coordinates: p } };
          });
          map.getSource("pulses").setData({ type: "FeatureCollection", features: feats });
        }
        raf = requestAnimationFrame(tick);
      };
      if (!REDUCED) raf = requestAnimationFrame(tick);
    }).catch((e) => !dead && setFailed(e.message || "The map could not load."));
    return () => { dead = true; cancelAnimationFrame(raf); if (M.current) { M.current.map.remove(); M.current = null; } };
  }, []);

  // put the people on it, then glide from the globe down to you
  const dataKey = mine.data && matched.data ? "ok" : mine.data ? "map" : "";
  useEffect(() => {
    const m = M.current;
    if (!ready || !m || !dataKey) return;
    const { map, overlay } = m;
    const hg = built.groups.find((g) => g.isHome) || null;
    overlay.setGroups(built.groups, hg);
    const pt = (lon, lat, props = {}) => ({ type: "Feature", properties: props, geometry: { type: "Point", coordinates: [lon, lat] } });
    map.getSource("glow").setData({ type: "FeatureCollection", features: home ? [pt(home.lon, home.lat)] : [] });
    const others = [];
    for (const g of built.groups) g.people.filter((p) => p.kind === "suggested").forEach((p, i) => others.push(pt(...jitter(p.id, g.lat, g.lon, i), { id: p.id })));
    map.getSource("others").setData({ type: "FeatureCollection", features: others });
    const arcs = [];
    if (home) {
      for (const g of built.groups) {
        if (g.isHome || km(home, g) < 8) continue;
        if (g.people.some((p) => p.kind === "known")) arcs.push({ pts: arc(home, g), w: g.w || 2.4, wait: false });
        else if (g.people.some((p) => p.kind === "waiting")) arcs.push({ pts: arc(g, home), w: 2, wait: true });
      }
    }
    m.arcs = arcs;
    const line = (a) => ({ type: "Feature", properties: { w: a.w }, geometry: { type: "LineString", coordinates: a.pts } });
    map.getSource("arcs").setData({ type: "FeatureCollection", features: arcs.filter((a) => !a.wait).map(line) });
    map.getSource("waits").setData({ type: "FeatureCollection", features: arcs.filter((a) => a.wait).map(line) });
    if (!m.flown && home) {
      m.flown = true;
      map.jumpTo({ center: [home.lon + 35, 28], zoom: 1.1 });
      setTimeout(() => nearMe(REDUCED ? 0 : 3200), REDUCED ? 0 : 500);
    }
  }, [ready, dataKey]);

  const nearMe = (duration = 1400) => {
    const m = M.current;
    if (!m || !home) return;
    const close = built.groups.filter((g) => km(home, g) < NEAR_KM);
    if (close.length > 1) {
      const b = new window.maplibregl.LngLatBounds();
      close.forEach((g) => b.extend([g.lon, g.lat]));
      m.map.fitBounds(b, { padding: m.overlay.pad(), maxZoom: 8.6, duration, essential: true, curve: 1.6 });
    } else m.map.flyTo({ center: [home.lon, home.lat], zoom: 8.4, duration, essential: true });
  };
  const wholeWorld = () => M.current && M.current.map.flyTo({ center: [home ? home.lon + 30 : 0, 25], zoom: 1.2, duration: 1600, essential: true });
  const zoomBy = (d) => M.current && M.current.map.easeTo({ zoom: M.current.map.getZoom() + d, duration: 300 });

  const reach = mine.data && mine.data.reach;
  const nOthers = built.groups.reduce((n, g) => n + g.people.filter((p) => p.kind === "suggested").length, 0);
  const nWait = built.groups.reduce((n, g) => n + g.people.filter((p) => p.kind === "waiting").length, 0);
  return html`<div class="map-screen" ref=${box}>
    <div class="map-gl" ref=${gl} aria-label="Map of the cities where your people are based"></div>
    <div class="map-over" ref=${over}></div>
    ${!ready && !failed ? html`<div class="map-loading"><span class="dotpulse"></span></div>` : null}
    <div class="map-top">
      <a class="ask-pill" href="#/ask"><span class="ask-spark"><${Icon.spark} /></span><span>Who are you looking for?</span></a>
      <div class="seg" role="group" aria-label="View">
        <button class=${far ? "" : "on"} onClick=${() => nearMe()} disabled=${!home}>Near me</button>
        <button class=${far ? "on" : ""} onClick=${wholeWorld}>World</button>
      </div>
    </div>
    ${reach ? html`<div class="map-reach">
      <b>${reach.people}</b> people <i></i> <b>${reach.cities}</b> cities <i></i> <b>${(reach.countries || []).length}</b> countries</div>` : null}
    <div class="map-zoom">
      <button class="round-btn" aria-label="Zoom in" onClick=${() => zoomBy(1)}><${Icon.plus} /></button>
      <button class="round-btn" aria-label="Zoom out" onClick=${() => zoomBy(-1)}><${Icon.minus} /></button>
      <button class="round-btn" aria-label="Back to my city" onClick=${() => nearMe()}><${Icon.locate} /></button>
    </div>
    <div class="map-legend" aria-label="Key">
      <span><i class="lg-arc"></i>Your people</span>
      ${nWait ? html`<a href="#/activity"><i class="lg-wait"></i>${nWait} waiting for you</a>` : null}
      <a href="#/people"><i class="lg-dot"></i>${nOthers} you could meet</a>
    </div>
    ${failed || mine.error ? html`<div class="map-hint"><div><b>The map could not load</b><span>${failed || mine.error}</span></div></div>` : null}
  </div>`;
}
