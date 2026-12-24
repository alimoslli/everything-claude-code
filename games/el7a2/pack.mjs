/** node pack.mjs <out>: the whole game as one page, so a phone makes one request to open it.
 * Many phones on one Wi-Fi then look like a few visitors, not a flood, and a page is never half loaded.
 * Playing alone needs every question too; that part is solo.js, fetched only then. */
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const out = process.argv[2] ?? 'dist', here = new URL('./', import.meta.url), read = (f) => readFile(new URL(f, here));
const base = { absWorkingDir: here.pathname, bundle: true, minify: true, format: 'esm', target: 'es2020', charset: 'utf8', write: false, legalComments: 'none' };
const once = (s, a, b) => { if (s.split(a).length !== 2) throw new Error(`expected once: ${a}`); return s.replace(a, () => b); };

const solo = (await build({ ...base, entryPoints: ['engine.js'] })).outputFiles[0].text;
const tag = createHash('sha256').update(solo).digest('hex').slice(0, 10);
const bundled = (await build({ ...base, entryPoints: ['app.js'], plugins: [{ name: 'solo', setup: (b) => b.onResolve({ filter: /engine\.js$/ }, () => ({ path: `./solo.js?v=${tag}`, external: true })) }] })).outputFiles[0].text;
// Some browsers remember a failed download for good, so the second try asks under a new name.
const app = once(bundled, `import("./solo.js?v=${tag}")`, `import("./solo.js?v=${tag}").catch(()=>import("./solo.js?v=${tag}&t="+Date.now()))`);
if (/(^|[;}])import[^(]{0,80}solo\.js/.test(app)) throw new Error('the first page waits for all the questions');
if (/<\/script/i.test(app)) throw new Error('the page script is not right');

let css = (await build({ ...base, entryPoints: ['style.css'], loader: { '.woff2': 'dataurl' } })).outputFiles[0].text;
let html = (await read('index.html')).toString();
html = once(html, '<link rel="stylesheet" href="style.css">', `<style>${css}</style>`);
html = once(html, '<script type="module" src="app.js"></script>', `<script type="module">${app}</script>`);
html = once(html, '<link rel="icon" href="icon.png">', `<link rel="icon" href="data:image/png;base64,${(await read('icon.png')).toString('base64')}">`);
if (/(src|href)="(app|net|style)/.test(html) || /url\((?!["']?data:)/.test(css)) throw new Error('something is still a separate file');
await mkdir(out, { recursive: true });
await Promise.all([writeFile(`${out}/index.html`, html), writeFile(`${out}/solo.js`, solo)]);
console.log(`one page, ${Math.round(html.length / 1024)} KB; solo part ${Math.round(solo.length / 1024)} KB`);
