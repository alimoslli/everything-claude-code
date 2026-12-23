#!/bin/bash
# Used by the hosting build: fetch the files of one commit, then the two packages.
set -euo pipefail
B="https://raw.githubusercontent.com/alimoslli/everything-claude-code/${1:?commit}/games/el7a2"
mkdir -p public live
get() { curl -fsSL --retry 4 --retry-all-errors "$B/$1" -o "$2/$1"; }
for f in index.html one.html app.js net.js dom.js sound.js qrcode.mjs style.css engine.js match.js data.js cards.js icon.png preview.png barlow-600.woff2 barlow-800.woff2 cairo-arabic.woff2; do get "$f" public & done
for f in server.js engine.js match.js data.js; do get "$f" live & done
wait
for f in public/data.js public/app.js public/cairo-arabic.woff2 live/server.js live/data.js; do test -s "$f"; done
npm install --no-audit --no-fund
get pack.mjs public && mv public/pack.mjs live/
cp public/{index.html,app.js,net.js,dom.js,sound.js,qrcode.mjs,style.css,icon.png,*.woff2} live/
node live/pack.mjs "$PWD/public"
rm live/{index.html,app.js,net.js,dom.js,sound.js,qrcode.mjs,style.css,icon.png,*.woff2,pack.mjs}
test "$(wc -c < public/index.html)" -gt 100000
