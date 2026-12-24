# Question packs

One text file for each pack, and a second one with more (`mama.txt`, `mama.2.txt`). After a change, run `npm run data` and `npm test`.

Only ever add to the end of a file, or start a `.3.txt`. Phones remember which questions they have seen by position, and challenge links point at positions.

```
PACK mama

LIST Name something Mama says when you go out
THINGS
10 Take a jacket = jacket, khod jacket, خد جاكيت ; ...
25 ...
50 ...
75 ...
100 ...
WRONG something that looks right but must not count

LINE Saying | Elly ekhtasho ___ | اللي اختشوا ___ | mato ; matu ; ماتوا
VS An ostrich is scared. What does it do? | Runs or lies flat | Hides its head in sand | It could not breathe in there. | https://...
SAME The best thing on top of koshary
NUMBER In 1971 a student drew the Nike logo. How many dollars did she get? | 35 | dollars | She later got shares too. | https://...
```

- `LIST`: `;` between answers, `=` before the other ways to type one, `,` between those. The number in front is the points: 10 is what everybody says, 100 is rare but makes everybody say "oh true!". `THINGS` for everyday words, `NAMES` for proper names, which are checked more strictly.
- `LINE`: kind, line with one gap, the same in Arabic letters, everything that counts.
- `VS`: question, right answer, wrong answer, why, where that was checked.
- `NUMBER`: question, answer, unit, why, where that was checked.
- `LIST2`, `LINE2`, `VS2` and 3 are harder, and come later in a game.

No religion, no politics, no private people, nothing that needs explaining. If nobody shouts an answer within two seconds, it is not a good question.
