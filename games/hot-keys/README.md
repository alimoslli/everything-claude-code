# Hot Keys

A fast, shouty party game for teams of two, for 4 to 20 friends. Half of it is on the phones, half of it is at the table. No app, no accounts, no acting. The cards are in simple English and about life in New Cairo, Egypt and the Middle East.

You need: phones, and a set of keys you don't mind throwing.

## How it works

1. **The other pairs trap you.** They see your topic and its 10 answers on their phones, and secretly trap 3 of them.
2. **You get 45 seconds.** Only the partner **holding the keys** can talk. Say a right answer and the phones go *ding*: throw the keys to your partner, who has to find the next one.
3. **Hit a trap and you swap seats** before anyone talks again. The clock doesn't stop, and whoever set that trap gets a point.
4. A right answer is **+1**. The **last round counts double**. Most points wins.

The obvious answer is always the risky one, so the same card plays differently every time.

House rules: English or Arabic, it's the idea that counts. If there's a fight over an answer, it counts. No room to get up (a car, a booth)? Choose "Lose 7 seconds" before you start.

## Teams

- **Teams of two**, everyone against everyone, up to ten pairs. An odd number makes one team of three.
- **Two big teams**, if you'd rather be loud together.

A game is 10 to 20 turns, about 15 to 25 minutes. The host can end it any time.

**Only one phone?** Pick "Only one phone?" on the first screen and pass it round. It needs no signal once the page has loaded.

## Cards that don't repeat

Every phone remembers the cards it has seen. When a new game starts, the room skips anything that anyone at the table has played before, until the whole box is used up.

## For whoever looks after the code

```bash
bun install
bun run test
bun run build
npx wrangler dev
```

- `src/engine.js`: every rule, as pure functions. The server and one-phone mode run the same file.
- `src/cards.js`: the cards. **Only add to the end of a pack.** Phones remember cards by position, so moving or deleting one makes them forget.
- `src/room.ts`: one Durable Object per room: sockets, clock, storage. A room is wiped after 8 hours without a touch.
- `public/app.js`: the screens. A phone is only ever sent what it may see, so the pair that is up can't find the answers in the page.
- All the clocks and numbers are in `T` and `LAPS` at the top of `src/engine.js`.

Fonts: Coustard and Alegreya Sans, both under the SIL Open Font License (`public/fonts`).
