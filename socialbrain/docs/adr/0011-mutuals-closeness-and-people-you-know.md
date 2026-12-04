# 11. Warm mutuals, people you already know, and asking among them

**Status:** accepted

## Context

From the product owner:

> "If I need something done in Germany, I would open that map to see who I have connections in
> Germany, and then I'd ask my app: I need someone for this. It will find who in my
> connections can do it, or who from the new connections."

> "Focus a lot on mutuals… you're more likely to get a match if it has a mutual. The more
> you're closer to that mutual, the better that match is. If our mutual I'm not very close
> with, it doesn't mean as much… you can already add people you already know to this app, and
> then that mutual thing would play a bigger role."

Before this decision, the engine counted a shared contact as a short path. All mutuals were
equal, and the only ties were the ones the app made itself (introductions) or that a source
reported. A member could not say "this is my best friend", and could not ask a question
only of the people they already know.

## Decision

1. **Closeness, privately stated** (`identity/known.py`, table `tie_closeness`). Four
   levels: we have met (0.3), friend (0.55), close friend (0.75), best friend (0.9). Each side
   sets their own level, and it is shown only to them. The tie counts at the lower of the two,
   so nobody can make a tie warmer than the other person thinks it is.
2. **Adding someone you already know, by code** (table `know_invites`). One member makes a
   single-use code (shown as `XXXXX-XXXXX`, stored only as a hash, valid for seven days) and
   gives it to the other in person or by message. When the other accepts it, both are
   connected. There is no directory, no search and no address-book upload: the app never
   suggests "people you may know". A code cannot be used by its maker, by a held or deleted
   account, or between people where one blocked the other.
3. **Introductions grow warmer as they last.** An introduction both accepted starts at 0.5.
   Each follow-up answered "still in touch and still valuable" adds 0.1, up to 0.85; "faded"
   takes off 0.15, down to 0.15. So a connection the app made becomes, over months, as
   strong as a friendship the member brought with them.
4. **Mutuals weighted by warmth** (`graph/store.py`). For a candidate pair *a*, *b*, each
   shared contact *x* contributes
   `warmth = s(a,x) · s(x,b) / log(max(deg x, 2) + 1)`
   (close on both sides counts most, and someone who knows everyone counts less). The path
   term is `1 − exp(−2 · Σ warmth)` and multiplies the score by up to 1.35, as before. Only
   ties where both people allow path discovery are used. Mutuals are listed in warmth order
   in explanations ("through Mira"), without saying how close anyone is.
5. **Asking among the people you know** (`matching/within.py`, `agents/missions.py`,
   `core/places.py`). A request may name a place ("in Germany", "around Lisbon") and a scope:
   "among my connections" or "who do I know" searches only people you are connected to;
   "a new connection" or "someone I don't know" searches only new people; otherwise both,
   known people first. The place filter applies to both lists. An unknown place is ignored,
   and the answer says so. People you know are ranked by how well they answer, then by how
   close you are.

New endpoints: `GET /api/known`, `POST /api/known/invite`, `POST /api/known/accept`,
`PUT /api/known/{id}`, `DELETE /api/known/{id}`. `GET /api/meta` lists the closeness levels.

## Consequences

- Nothing about anyone's closeness to a third person is ever shown. A member sees their own
  levels and the names of mutuals; never "Mira calls Sam a best friend".
- The world map concept (`docs/design/src/world.html`) shows only people you are connected
  to, by city, never by exact place. New people appear on it only as answers to a request,
  drawn from the mutual who would introduce you.
- The benchmark does not test this. Its simulated outcomes do not depend on shared
  contacts, so it cannot show whether a warm mutual makes an introduction work better. After
  the change: mutual value of the top 5 is 0.556 (seeds 0.546, 0.560, 0.561), one-way 0.547,
  selection 299.7 introductions and 161.8 expected successes for 200 members. All unchanged
  within noise from [results](../results.md), which were not regenerated. The weighting is a
  product decision until the validation study measures it (acceptance and six-month value,
  split by whether there was a mutual and how close).
- Places come from a small built-in list of about 60 cities and their countries. A real
  version needs a proper gazetteer.

## Revisit when

- The validation study shows how much a mutual, and a close one, actually changes outcomes:
  then fit `MUTUAL_K` and `PATH_BONUS` to it.
- Members want to see which mutual would introduce them before asking (today it is shown
  only in answers to a request).
