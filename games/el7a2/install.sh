#!/bin/bash
# Used by the hosting build: fetch the files of one commit, then the two packages.
set -euo pipefail
B="https://raw.githubusercontent.com/alimoslli/everything-claude-code/${1:?commit}/games/el7a2"
mkdir -p public live
get() { curl -fsSL --retry 4 --retry-all-errors "$B/$1" -o "$2/$1"; }
for f in index.html one.html app.js net.js dom.js sound.js qrcode.mjs style.css fx.js cast.js back.js voice.js sayings.js packs.js sizes.js engine.js match.js data.js cards.js icon.png share.png barlow-600.woff2 barlow-800.woff2 cairo-arabic.woff2 lalezar-arabic.woff2 lalezar-latin.woff2; do get "$f" public & done
for f in server.js engine.js match.js data.js packs.js; do get "$f" live & done
wait
for f in public/{data.js,app.js,cairo-arabic.woff2,lalezar-arabic.woff2,one.html,cards.js,share.png,icon.png} live/{server.js,data.js,engine.js,match.js,packs.js}; do test -s "$f"; done
npm install --no-audit --no-fund
get pack.mjs public && mv public/pack.mjs live/
PAGE=(index.html app.js net.js dom.js sound.js fx.js cast.js back.js voice.js sayings.js sizes.js qrcode.mjs style.css icon.png)
(cd public && cp "${PAGE[@]}" ./*.woff2 ../live/)
node live/pack.mjs "$PWD/public"
(cd live && rm "${PAGE[@]}" ./*.woff2 pack.mjs)
test "$(wc -c < public/index.html)" -gt 100000
