/** node content/voice.mjs <lines.json> <sayings.json>: writes voice.js (what the sayes says) and sayings.js (what is painted on the backs). */
import { readFileSync, writeFileSync } from 'node:fs';
const [lines, sayings] = process.argv.slice(2), read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const out = (f, name, note, o) => writeFileSync(new URL(`../${f}`, import.meta.url), `/** ${note} */\nexport const ${name} = {\n${Object.entries(o).map(([k, v]) => `  ${k}: [\n${v.map((x) => `    ${JSON.stringify(x)},`).join('\n')}\n  ],`).join('\n')}\n};\n`);
if (lines !== '-') out('voice.js', 'VOICE', 'Am Fadel, the sayes: [what he says, what the Franco means]. Never while the clock runs.', read(lines));
if (sayings) out('sayings.js', 'SAY', 'Painted on the backs: [Arabic, Franco, what it means]. Things people in Syria and Egypt really say, nothing made up here. cars: one list for each vehicle.', read(sayings));
