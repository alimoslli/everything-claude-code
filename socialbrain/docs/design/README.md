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
| Key and lock, pegboard, stamp | "I don't want it to look like different things in real life." |
| Dents and bumps | Rejected. |
| Line and direction (`line/`) | "Not understanding or make sense enough." |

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

## Open: your world, on a map (`src/world.html`)

From the product owner: open a map, see who you know in Germany, ask "I need someone for
this", and get the people you already know who can do it, then new people, through a mutual,
with the closest mutual first.

- You are on your city, as your print. People you are connected to sit on their cities (never
  an exact place), with a line to you that is heavier the closer you are, or the longer an
  introduction has lasted.
- New people never sit on the map. They appear only as answers to a request, drawn as a
  dotted accent line from the mutual who would introduce you.
- The side panel is the whole app in one column: the ask box, introductions waiting for you
  (hold to say yes), people by country, and adding someone you already know by code with how
  close you are. A person opens their check-ins, what they shared, a message button and a
  private report.
- Three hand-made styles, to find an identity: Ink (hatched land, a doubled jittery
  coastline), Print (land drawn as fingerprint ridges), Watercolour (soft washes).
- The people are illustrative. Land outlines: Natural Earth 1:110m (public domain), in
  `src/world.js`. The engine behind it is in
  [decision 11](../adr/0011-mutuals-closeness-and-people-you-know.md).

Also shown, with no verdict yet: `narrowing/` (a grid of people narrowing to the few who fit
both ways) and `src/live.html` (a print drawn as it is read).

## Open: the map and the print together (`src/together.html`)

Two views of the map:

- **Around your city.** Your home city, the one you chose, never your live location. Detailed
  coastline (Natural Earth 1:10m), borders, country and city names, ripples at sea. People in
  other cities wait at the edge of the map, pointing towards where they are.
- **Whole map.** Only the countries where your people are are inked; the rest is blank. A
  country waiting on an answer is outlined in red. A card says the map fills in as you meet
  people, with "Start matching" and "Add someone you know".

People and prints:

- Someone you are not connected to is a plain dot with a name. No print at all. Tapping them
  shows only why you two came up and the mutual friend.
- Once you connect, their print appears, and a profile *is* their print: what they are looking
  for, do, have made, love, listen to, where and when, what they offer back. At first only the
  lines that relate to why you met are inked; the rest are faint. Each conversation, meeting or
  check-in inks one more line ("You discovered something about Sam: tennis"). Close friends
  start with most of their print showing. Red is what you have in common. Nothing private is
  ever on it. A second view, "What you share", is your print and theirs as one.
- Tapping yourself shows what your own print is made of, with one guess waiting for your yes.

It opens with a six-step walkthrough for people new to the project, ending on "Try it". Add
`?nointro` to the address to skip it. `../socialbrain-concept.html` is the same page in one
file, for sending to someone.

## Still wanted

Approval of the combined direction above before the web app is rebuilt around it, and a
choice of map style (ink, print or watercolour).

## How the boards are made

Everything in `src/` is plain HTML and canvas, no build step. `print.js` draws a print per
pixel from a scalar field; `lab.js` lays out boards and callouts. `data.js` is a snapshot of
the synthetic demo network (invented people, no credentials), so every number and name on a
board came out of the engine. `shot.js` renders a page to an image with Playwright:

    node shot.js file://$PWD/p1.html out.png 1200 900 2
