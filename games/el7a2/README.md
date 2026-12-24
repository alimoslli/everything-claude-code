# El7a2!

A live party game for 2 to 20 people, everyone on their own phone and everyone for themselves. Teams of two are an option in the waiting room, and one person can play alone. Play it at https://el7a2.vercel.app

You are one of ten Egyptian vehicles on a road trip with six stops. Every stop is a round of about a minute, and the last one is worth double:

- **El7a2!** Type as many answers as you can. The first to type one keeps it.
- **Kammel!** A line everybody knows, with one word missing.
- **Da wala da?** Two answers, one is right, and it is never the one you think.
- **Belzabt** The closest guess to a number.
- **Nafs el dema8** Type what you think the others will type.
- **Meen fadel?** One answer each, again and again, until one is left.
- **El final** The first round again, for double points.

Rare answers are worth more, quick answers get up to 30 on top, and every letter adds 2. The winner of a round takes 200 points from somebody. When an answer is not on the list, the others vote on it.

Questions come in 16 packs. A game climbs through five gears: the better the table does, the harder it gets, and from gear 3 the obvious answers are banned. Every phone remembers what it was shown, so nothing comes back until a pack has run out.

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
- `app.js`, `net.js`, `dom.js`, `style.css`: the phone.
- `cast.js`: the ten vehicles, 3am Fadel who parks them, and the roads. `voice.js`: what he says. `sayings.js`: what is painted on the backs. `back.js` draws a back and the picture to share.
- `fx.js`: everything that flies, falls and shakes. `sound.js`: every sound, made in the browser. Leave `tick`, `count` and `beat` alone.
- `packs.js`: the names of the packs. `content/packs/`: the questions, in plain text. `npm run data` builds `data.js`, `cards.js` and `sizes.js` from them.
- `one.html`, `cards.js`: the version that needs only one phone.
