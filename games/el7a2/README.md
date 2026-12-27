# El7a2!

A live party game for 2 to 20 people, everyone on their own phone and everyone for themselves. Teams of two are an option in the waiting room, and one person can play alone. Play it at https://el7a2.vercel.app

One tap on Start, and four short rounds go by themselves in about five minutes. Then the next game starts, unless somebody stops it. Friends can join at any moment.

- **Type fast!** Type as many answers as you can. The first person to type one keeps it.
- **Tap fast!** Two choices, tap the right one.
- **Match!** Type what you think everyone else is typing.
- **Double points!** The first round again.

Every screen says one thing. How a round works is shown by a small demo that plays itself, and while people type they only see the question, their own answers, the clock and their points.

Most questions have no right answers. Every answer is worth the same there, it stays in the words of whoever typed it, and when the game does not know it the others can throw it out. The lists in `content` are only used to notice that two people said the same thing, in any spelling. A few questions have real answers, like cities or singers (`REAL` in `content/build.mjs`): only those show what nobody said, and pay more for a rare one. Quick answers get up to 30 on top, and longer ones up to 20. The winner of a round takes 200 points from somebody.

Any Franco spelling of a word is that word (`ka3b`, `kaab` and `ka3eb` are كعب), and heels are the same thing. A typo is not: it stands as its own answer, and the friends decide.

The questions are one mix: Aleppo, the rest of Syria, a bit of life in Egypt, and things everybody knows. Every group game has at least one list about Halabis. Questions, answers and buttons are in English or Franco, never in Arabic script; only the sayings on the backs of the cars are. Every phone remembers what it was shown, so nothing comes back until the list has run out.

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
- `cast.js`: the ten vehicles and the sayes who ends every round. `sayings.js`: what is painted on the backs. `back.js` draws a back and the picture to share.
- `fx.js`: everything that flies, falls and shakes. `sound.js`: every sound, made in the browser. Leave `tick`, `count` and `beat` alone.
- `content/v5/`: the questions, in plain text. `npm run data` builds `data.js` from them, and refuses Arabic script in anything people read.

A phone that cannot draw a screen, or whose browser translates the page, mends it by itself and sends the error and the kind of phone (no name, no code) to the server's log.
