/** What older phones do not have yet (iPhones before iOS 15.4 and 16). It has to run before everything else. */
const add = (o, k, value) => { if (o && !o[k]) Object.defineProperty(o, k, { value, writable: true, configurable: true }); };
function at(i) { const n = Math.trunc(i) || 0; return this[n < 0 ? this.length + n : n]; }
add(Array.prototype, 'at', at); add(String.prototype, 'at', at);
add(String.prototype, 'replaceAll', function replaceAll(a, b) { return a instanceof RegExp ? this.replace(a, b) : this.split(a).join(b); });
// The rules only ever copy plain data.
add(globalThis, 'structuredClone', (x) => JSON.parse(JSON.stringify(x)));
add(globalThis.CanvasRenderingContext2D?.prototype, 'roundRect', function roundRect(x, y, w, h, r = 0) {
  const most = Math.min(Math.abs(w), Math.abs(h)) / 2, four = Array.isArray(r) ? r : [r], [a, b = a, c = a, d = b] = four.map((v) => Math.min(v, most));
  this.moveTo(x + a, y); this.arcTo(x + w, y, x + w, y + h, b); this.arcTo(x + w, y + h, x, y + h, c); this.arcTo(x, y + h, x, y, d); this.arcTo(x, y, x + w, y, a); this.closePath();
});
