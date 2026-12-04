# 10. Profiles that open in stages, something in return, and a first message

**Status:** accepted

## Context

Three observations about what happens around an introduction.

- **A full profile is the wrong thing to show a new connection.** Someone introduced to a
  senior engineer for advice has no use for that person's music, and the engineer did not
  agree to show it. Someone introduced over a shared college and the same bands should see
  exactly that. Showing everything to everyone is also what turns a product into a place to
  browse people.
- **Value is not only skills.** A newcomer asking an expert for advice often has nothing
  professional to give back, but may have something else: a staff discount, a spare ticket,
  a room to lend. Without a way to say so, the engine scores the match as one-sided and
  buries it.
- **The first line is the hardest part.** The engine knows why two people were introduced.
  The two people are left to guess how to begin.

## Decision

1. **Three stages** (`introductions/reveal.py`).
   - `suggested`: before both said yes. A name, a headline and the reasons. Nothing to browse.
   - `connected`: both said yes. Each sees the other's shareable items in the parts of the
     profile the match reasons point at (a match on music opens music; a match on skills
     opens skills and projects), plus what each offers in return.
   - `open`: each has separately chosen to open their full profile to the other. All
     shareable items and the bio. Either can close it again.
   Only items the owner marked shareable appear at any stage. Personal choices appear in none.
2. **Something in return** (`Dimension.PERK`). A member describes, in up to 120 characters,
   what they can offer that is not a skill. When the person who gains more from a match
   offers one, the other person's value is raised by 15%, to parity at most. It is named to
   both in the explanation. It does not apply when the one who gains more is looking for a
   friend, an activity partner or a music friend: company is not paid for.
3. **A drafted first message** (`introductions/opener.py`). Written from the stored reasons
   by templates, returned only with an introduction both accepted, edited and sent by the
   member. The system never writes to anyone.

## Consequences

- There is no profile page to browse, at any stage, for someone you were not introduced to.
- The slice is made of profile items. Posts and imported content shown by topic would follow
  the same rule and are not built.
- A perk is the one place where a member's own words are stored readable and shown to
  someone else. It is shown only inside a match explanation and the connected profile; the
  data map says so.
- A perk can only close a gap. It cannot lift a pair above the value the better-served side
  already had, so it cannot buy a match that does not fit.
- The templates are plain. They are a seam for a language model, with the same inputs.

## Not decided: being open to more than friendship

The product direction is that people who might suit each other romantically are introduced
through something real they share, without the introduction being labelled as romantic. That
is not built. The version that seems safe is: it applies only between two people who have
each privately switched it on; the switch says plainly that some introductions will be with
people who are also open, and that they will not be marked; the introduction always leads
with real shared ground; it never touches professional needs. It needs member-chosen data on
who is open to whom, and a decision from the product owner before any of it is written.

## What would change this

- Members opening full profiles almost always, or almost never: collapse or rethink the stages.
- Perks used as bait or to pressure people: restrict to a fixed list, or remove.
- A language model good enough to write the first message: replace the templates.
