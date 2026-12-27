/** node content/sayings.mjs content/sayings.json: writes sayings.js, what is painted on the backs. */
import { readFileSync, writeFileSync } from 'node:fs';
const o = JSON.parse(readFileSync(process.argv[2], 'utf8'));
writeFileSync(new URL('../sayings.js', import.meta.url), `/** Painted on the backs: [Arabic, Franco, what it means]. Things people in Syria and Egypt really say, nothing made up here. cars: one list for each vehicle. */\nexport const SAY = {\n${Object.entries(o).map(([k, v]) => `  ${k}: [\n${v.map((x) => `    ${JSON.stringify(x)},`).join('\n')}\n  ],`).join('\n')}\n};\n`);
