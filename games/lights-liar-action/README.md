# Lights, Liar, Action!

A party game for 4 to 20 friends, played on the phones already in your pockets. No app, no accounts, no trivia.

## The one rule

Everyone on stage gets the same thing to act. Except one phone is lying, and its owner has no idea. Every crew then picks whose phone lied. Right is a point. First to five wins.

## A scene, start to finish (about 90 seconds)

1. **Read.** One crew goes on stage. Hold your phone to see what to act. Four phones say "peeling a boiled egg". One says "peeling a stubborn price sticker off a cup". Nobody is told whose is different.
2. **Action.** Line up, shut your eyes, act, no words. Five seconds in, the other crews shout a twist from their phones ("Slow motion!", "There's a wasp!"). Eyes open, keep going.
3. **Close-ups.** Three and a half seconds each, one at a time. Nowhere to hide.
4. **Argue.** Blame anyone. Never say what you were acting. If a phone filmed the scene, replay it in slow motion, face by face.
5. **Phones up.** Everyone on stage holds up their screen. All white, except one red.

Every crew picks, including the one on stage. That is why acting badly on purpose does not pay: your own crew has to read you too.

| People | What happens |
| --- | --- |
| 4 or 5 | No crews. Everybody acts, everybody picks. If most of the table is fooled, nobody scores. |
| 6 to 11 | Two crews |
| 12 to 15 | Three crews |
| 16 and up | Four crews |

**Only one phone?** Choose "Pass it around". It runs entirely on that phone and keeps working without a signal once the page has loaded.

## Why it does not go stale

- Nothing to know, so nobody can memorise the answers.
- 287 hand-written look-alike pairs, plus 83 actions that each go with any of 44 mood pairs (3,652 mixes), plus impressions of the people at your table.
- 54 shouted twists on top.
- Every phone remembers what it has played. A new night avoids anything **anyone** at the table has already seen, until the pile runs out.

## Privacy

Players type a first name and nothing else. A room is wiped after eight hours without activity. Replay clips stay in the filming phone's memory, are never uploaded, and vanish when the page closes.

## How it is built

| File | Job |
| --- | --- |
| `src/engine.js` | Every rule, as pure functions. Runs on the server for a room and in the browser for one phone. |
| `src/scenes.js` | Everything you can be asked to act |
| `src/room.ts` | One Durable Object per room: sockets, clock, storage |
| `public/app.js` | The screens |
| `public/tape.js` | Filming and slow-motion replay |
| `public/sound.js` | Music, effects and the director's voice, all synthesised |
| `public/faces.js` | The cut-paper characters, drawn from one number |

```bash
bun install
```

```bash
bun run test
```

```bash
bun run build && bunx wrangler dev
```

Phones only learn what they are allowed to know: the answer is not sent to anyone until the reveal.

Fonts: Londrina Solid and Familjen Grotesk (SIL Open Font License). QR codes: qrcode-generator (MIT).
