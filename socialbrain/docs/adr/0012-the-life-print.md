# 12. The life print

**Status:** accepted

## Context

From the product owner: prints "have to look more like actual fingerprints now: more detailed,
interactive, and more unique… perfect to show a person's life, be interactive, and have those
layers… all these different connections and different things someone's profile has." And:
"later, we'll have additions and then maybe photos… always keep it open for the idea."

The earlier print drew one ring per profile item. A person with ten things got ten thick rings,
which read as a target, not a fingerprint, and could not grow without changing shape.

## Decision

`web/print.js` (engine) and `web/print-view.js` (on screen, and the mapping from the API).

1. **The whole fingertip is always there, faintly.** About 30 ridges at real density, with ridge
   endings, forks and pores. The pattern (whorl, loop, arch) follows what the person is looking
   for; everything else (tilt, core, warp, where endings and forks fall) is seeded by their id, so
   no two prints are alike and a person's print never changes shape.
2. **Every dark stroke is one thing in their life.** Items are inked over the faint ridges. A
   stroke's length follows how strongly it is held; a guess is a broken line, something private is
   dotted, something being looked for (or shared with the viewer) is in the accent colour.
3. **Layers run from the core outward:** what they are looking for, what they can do, what they
   have made, what they love, their music, their people, where and when, what they offer back,
   checked. Each layer gets a band of whole ridges sized by how much is in it; within a band,
   items are spread evenly and never fill it, so the print fills in as a person adds to it.
4. **Interactive.** Point at a stroke to see what it is and where it came from; tap a ring to
   see that layer alone; colour each layer; arrow keys walk the strokes. New items form in front
   of you.
5. **Someone else's print is only what you have discovered.** It is shown only once you are
   connected (never a blank print for a stranger), holds only what they shared with you (see
   ADR 11 and `introductions/reveal.py`), marks what you have in common, and says how many
   things are still to discover, never what they are.
6. **Open for later.** A layer is a name in a list (`LAYERS`); an item is `{id, layer, label,
   status, weight, detail, shared, media}`. The card already shows `media` (photos), so adding
   photos, new layers or new kinds of item needs no change to the engine.

Rendering: one pass works out each pixel's ridge, layer, item and position along it; every
frame after that is composed from those buffers (a few milliseconds), which is what makes
pointing, isolating and the forming animation cheap.

## Consequences

- Adding an item re-spreads the strokes in its layer; the ridges stay the same, so the print
  is recognisably the same print.
- Personal choices (the `identity` dimension) are never drawn.
- The design-lab drawing in `docs/design/src/print.js` is the earlier version and is kept as a
  record.
