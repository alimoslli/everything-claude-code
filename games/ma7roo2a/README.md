# Ma7roo2a!

A fast, shouty team game for 4 to 20 friends, on the phones already in your pockets. No app and no accounts. The cards are in Franco and about life in New Cairo, Egypt and around the Middle East.

**Ma7roo2a** means burned, like a joke everybody has heard already.

## How it works

One team is up. Everybody else can see the card and its 10 answers, and secretly **burns 3** of them: the ones they think will get shouted.

The team that is up strikes the match, sees the topic, and has **60 seconds** to shout answers.

- A good answer is **+1**.
- A burned one goes **BOOM** and takes **10 seconds** off the clock.
- The last lap counts **double**. Highest score wins.

So the obvious answer is always the risky one, and the same card plays differently every time.

If there's a fight over an answer, it counts, for points and for booms.

## Teams

- **Pairs**, everyone against everyone, up to 12 people. An odd number makes one team of three.
- **2, 3 or 4 bigger teams**, for any number. From 13 people it switches to four teams by itself.
- A team with fewer people than the biggest one gets 70 seconds instead of 60.

A game is 8 to 15 turns, about 10 to 20 minutes.

**Only one phone?** Pick "Play on one phone", choose how many teams, and hand it round. It needs no signal once the page has loaded.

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
- `public/app.js`: the screens. A phone is only ever sent what it may see, so the team that is up can't find the answers in the page.
- All the clocks and numbers are in `T` and `LAPS` at the top of `src/engine.js`.

Fonts: Coustard and Alegreya Sans, both under the SIL Open Font License (`public/fonts`).
