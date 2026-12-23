# El7a2!

A live party game for 2 to 20 people, each on their own phone, in teams of two or everyone solo. Play it at https://el7a2.vercel.app

Six rounds, about ten minutes: grab answers before the others do, guess the emojis, type the same thing as your partner, be the last team with an answer, get closest to a number, then a double-points final. After each round the winner takes 100 points from another team. When an answer isn't on the list, everyone else votes on whether it counts.

There is also a solo game with a daily set of questions and a challenge link, and `one.html`, the first version, which needs only one phone.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:8790. `node dev.mjs 8790 3` runs three servers that share a slow pretend cache, like the real hosting.

```bash
npm test
```

The public site serves everything as one page, so a table full of phones on one Wi-Fi makes few requests. `npm run pack` makes that page in `dist`, and `PAGES=$PWD/dist npm run dev` plays it.

## Where things are

- `engine.js`: every rule, with no clock or network of its own. The server and the solo game both use it.
- `match.js`: decides whether a typed answer is right. It forgives spelling, Franco numbers and Arabic letters.
- `server.js`, `api/ws.js`: live rooms. One server owns a room; others pass messages to it through the cache and take over if it stops.
- `app.js`, `net.js`, `style.css`, `sound.js`: the phone.
- `cards.js`, `content/`: the questions. `npm run data` builds `data.js` from them. Only add to the end of a list, because challenge links point at positions.
