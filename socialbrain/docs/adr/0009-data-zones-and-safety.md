# 9. Data zones, personal choices and member safety

**Status:** accepted

## Context

The product knows a lot about people, and it introduces strangers. Three things follow.

- **What the engine may read.** End-to-end encryption was considered and set aside: an engine
  that cannot read anything cannot match anyone. The question became which data the engine
  needs, and how to make sure nothing else reaches it.
- **Personal categories.** Faith, health, orientation, origin and politics must never be
  guessed. But a member who says "I want to meet other Muslim founders" is asking for
  something good, and refusing to use it would fail them.
- **Who is allowed in.** The product is for adults, must not become a dating app by the back
  door, and must give anyone a way out of a bad introduction.

## Decision

1. **Zones** (`privacy/zones.py`, [data map](../data-map.md)). Every stored field belongs to
   one of: engine, shown, vault, account, record, keys. The engine zone holds tags from the
   fixed vocabulary, numbers, dates and yes/no answers.
2. **The vault** (`privacy/vault.py`). Anything in a member's own words (the description of a
   need, notes, feedback comments, the bio, "Ask" requests, report details) is stored only as
   ciphertext under that member's key, through a `Sealed` field. The plaintext is never in a
   column, so bulk reads by the engine cannot pick it up. Deleting the account destroys the key.
3. **Personal choices** (`Dimension.IDENTITY`). Never inferred. A member may add one after an
   explicit confirmation. It lifts a match only when both people chose the same thing
   (`CHOSEN_BONUS`), is named only to those two, never filters anyone out, is excluded from
   hiring and job matching, from the vectors, from the learned model and from the trust score.
4. **Safety** (`safety/`). Sign-up requires the person's confirmation that they are 18 or
   older. A provider-neutral identity check can confirm a real adult and enforce one account
   per person; only the outcome and a keyed hash are kept. A member can report only someone
   they were introduced to; the report is private, blocks the pair for good, and withdraws a
   pending introduction. A threat or a suspected minor holds the account at once; otherwise two
   different reporters do. Removal records keyed hashes so the person cannot rejoin.

## Consequences

- A leak of the engine's tables exposes tags against member ids, not what people wrote.
- The rules are executable: a test fails if a field has no zone, if a vault field is not
  encrypted, if free text appears in the engine zone, or if the published map is out of date.
- Free text can no longer be searched or used for matching on the server. Turning words into
  tags has to happen when the member writes them, with their approval. That is the job the
  language model is being trained for, ideally on the member's own device.
- Personal topics and "I am under 18" are spotted with word lists, which miss things and flag
  harmless ones.
- The engine's data is still readable by the service while in use.
- Synthetic members who list politics as an interest now do so as a confirmed personal choice;
  the published benchmarks were regenerated and moved by 0.001 at most.

## What would change this

- A trained model that reads free text on the device: replaces the word lists, keeps the rule.
- Confidential computing for the engine: closes the "readable while in use" gap.
- Evidence from real members that a mutual lift on personal choices is too strong, too weak,
  or felt as exclusion: tune or remove `CHOSEN_BONUS`.
- Legal advice for a launch country that treats any of this differently, especially identity
  checks and special-category data.
