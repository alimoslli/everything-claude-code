# Design explorations

Nothing here is decided. This folder records what has been tried for the look and identity of
SocialBrain, what was rejected and why, so the next attempt does not repeat it. The interface
in `web/` is a test harness for the engine, not the product design.

## What is fixed

- The name is SocialBrain.
- Two modes of one palette: night (`#0b0c0f`, cream `#f3efe8`, amber `#ffb26b`) and paper
  (`#f7f2e8`, ink `#1d1a16`, red `#e4472b`).
- The product has a living mark, and the interface shows the engine working to find you
  people. You tell it who you want to meet.
- The mark must not look like an AI voice orb or waveform, a glowing light, or dots and nodes
  floating and connecting.

## Rejected

| Idea | Verdict |
|---|---|
| Ring with a dot | "Not it." |
| Fit (two shapes that interlock), Ampersand, Board | Rejected. "Maybe the fit has some good ideas." |
| Seesaw, Doors, Print, Cut-outs, Chairs, Drawbridge | "These look so dumb." No connection to the app. They led to the fingerprint. |
| A weave of threads as a second idea next to the fingerprint | Too similar to the fingerprint. |

## Open: the fingerprint (`print/`)

Liked as an idea; the boards are not approved. A member's print is drawn from their own
profile: one ridge per item, in bands (what you are looking for, skills, things made,
interests, music, when and where, what you give, what was checked). The line style is the
item's status: accent for what you are looking for, heavier for verified, broken for an
inferred guess awaiting your approval, dotted for private. The pattern follows the kind of
need: whorl to build, loop to learn or teach, arch for company.

Two people who are introduced share one print. The left half is yours, the right half is what
has been shown of them, and the accent ridges that cross the seam are the engine's actual
reasons. Faint lines stand for the part of them you have not been shown; they fill in as the
profile opens in stages.

1. `1-your-print.jpg`: anatomy of one print.
2. `2-two-prints-one-seam.jpg`: the pair print.
3. `3-watching-it-look.jpg`: the engine at work, with the real counts of a search.
   The counts on this board (150, 25, 13, 11) came from an earlier, cruder definition in a
   lab script. The engine now serves them properly (`matching/narrow.py`); for the same demo
   member it returns 150, 55, 45, 21. Redraw the board from the endpoint before reusing it.
4. `4-opening-up-and-yes.jpg`: staged reveal, and press-and-hold to say yes.
5. `5-the-app.jpg`: four screens in both modes.

## Open: somebody for something (`somebody-for-something/`)

From the founder's lines: "Have you ever wished you knew somebody for something? Find them
here. But what's your something?", "what you bring to the table", and "find your future
cofounder, gym partner, tutor, or your soulmate on here".

1. `1-somebody-for-something.jpg`: two questions as the whole front door: who you wish you
   knew, and what you are somebody for.
2. `2-your-table.jpg`: home as your table: a seat per wish, what you bring in the middle.

One conflict to settle: "soulmate" in the headline puts dating at the front door, while the
product rule so far is that romantic introductions are opt-in and come later.

## Still wanted

A direction that is not built on words and numbers, and that is not similar to the print.

## How the boards are made

Everything in `src/` is plain HTML and canvas, no build step. `print.js` draws a print per
pixel from a scalar field; `lab.js` lays out boards and callouts. `data.js` is a snapshot of
the synthetic demo network (invented people, no credentials), so every number and name on a
board came out of the engine. `shot.js` renders a page to an image with Playwright:

    node shot.js file://$PWD/p1.html out.png 1200 900 2
