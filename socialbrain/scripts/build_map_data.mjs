// Builds the map's own basemap files in web/data/, so the map needs no outside tile server.
//
//   cd <somewhere> && npm install world-atlas@2 us-atlas@3 topojson-client@3
//   NODE_PATH=<somewhere>/node_modules node scripts/build_map_data.mjs
//
// Inputs: Natural Earth outlines (public domain, via world-atlas and us-atlas) and the GeoNames
// cities already shipped in src/socialbrain/data/places.tsv.gz (CC BY 4.0).
// Outputs: web/data/basemap.json (land, borders, state lines) and web/data/labels.json.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";

const require = createRequire(path.join(process.env.NODE_PATH || ".", "x.js"));
const topo = require("topojson-client");
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const world = require("world-atlas/countries-50m.json");
const states = require("us-atlas/states-10m.json");

const r = (n) => Math.round(n * 1000) / 1000;
const roundGeom = (g) => {
  const ring = (c) => c.map(([x, y]) => [r(x), r(y)]);
  if (g.type === "Polygon") return { type: g.type, coordinates: g.coordinates.map(ring) };
  if (g.type === "MultiPolygon") return { type: g.type, coordinates: g.coordinates.map((p) => p.map(ring)) };
  if (g.type === "MultiLineString") return { type: g.type, coordinates: g.coordinates.map(ring) };
  if (g.type === "LineString") return { type: g.type, coordinates: ring(g.coordinates) };
  return g;
};

// Shoelace area and centroid of a ring, good enough for placing a label.
function ringStats(ring) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x0, y0] = ring[j], [x1, y1] = ring[i];
    const f = x0 * y1 - x1 * y0;
    a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  a /= 2;
  return a ? { area: Math.abs(a), x: cx / (6 * a), y: cy / (6 * a) } : { area: 0, x: ring[0][0], y: ring[0][1] };
}
function labelPoint(geom) {
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.type === "MultiPolygon" ? geom.coordinates : [];
  let best = null, total = 0;
  for (const p of polys) { const s = ringStats(p[0]); total += s.area; if (!best || s.area > best.area) best = s; }
  return best ? { lon: r(best.x), lat: r(best.y), area: total } : null;
}

const countries = topo.feature(world, world.objects.countries).features.filter((f) => f.properties.name !== "Antarctica");
const land = { type: "FeatureCollection", features: countries.map((f) => ({ type: "Feature", properties: { n: f.properties.name }, geometry: roundGeom(f.geometry) })) };
const borders = roundGeom(topo.mesh(world, world.objects.countries, (a, b) => a !== b));
const stateLines = roundGeom(topo.mesh(states, states.objects.states, (a, b) => a !== b));
writeFileSync(path.join(root, "web/data/basemap.json"), JSON.stringify({ land, borders, states: stateLines }));

// A few long names read better short on a small screen.
const SHORT = { "United States of America": "United States", "Dem. Rep. Congo": "DR Congo", "Central African Rep.": "Central African Rep.", "Bosnia and Herz.": "Bosnia", "Dominican Rep.": "Dominican Rep." };
const countryLabels = countries.map((f) => ({ ...labelPoint(f.geometry), name: SHORT[f.properties.name] || f.properties.name }))
  .filter((c) => c.lon !== undefined)
  .sort((a, b) => b.area - a.area)
  .map((c, i) => [c.name, c.lon, c.lat, i]);
// The centroid of the US lands in Kansas, which is right; nudge only the ones that fall in the sea.
const NUDGE = { "United States": [-98.5, 39.5], Canada: [-100, 58], Norway: [9, 61.5], Chile: [-71, -33], Russia: [95, 62], Indonesia: [114, -1.5], Croatia: [16, 45.4], Vietnam: [105.5, 20.5] };
for (const c of countryLabels) if (NUDGE[c[0]]) [c[1], c[2]] = NUDGE[c[0]];

const stateLabels = topo.feature(states, states.objects.states).features.map((f) => { const p = labelPoint(f.geometry); return [f.properties.name, p.lon, p.lat]; });
const STATE_NUDGE = { Florida: [-81.6, 28.1], Michigan: [-84.7, 43.6], Louisiana: [-92.4, 31], Hawaii: [-157, 20.6], Alaska: [-152, 64], Maryland: [-76.8, 39.1], Virginia: [-78.6, 37.6] };
for (const s of stateLabels) if (STATE_NUDGE[s[0]]) [s[1], s[2]] = STATE_NUDGE[s[0]];

const rows = gunzipSync(readFileSync(path.join(root, "src/socialbrain/data/places.tsv.gz"))).toString("utf8").split("\n");
const cities = [];
for (const line of rows) {
  const f = line.split("\t");
  if (f.length < 7 || f[0] === "C" || f[0] === "R" || f[0].startsWith("#")) continue;
  const pop = +f[6];
  const nearHome = f[3] === "US" || f[3] === "CA";
  if (pop >= 100000 || (nearHome && pop >= 30000)) cities.push([f[1], r(+f[5]), r(+f[4]), pop]);
}
cities.sort((a, b) => b[3] - a[3]);
writeFileSync(path.join(root, "web/data/labels.json"), JSON.stringify({ countries: countryLabels, states: stateLabels, cities }));
console.log(`land ${land.features.length}, countries ${countryLabels.length}, states ${stateLabels.length}, cities ${cities.length}`);
