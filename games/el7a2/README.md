# El7a2!

A trivia party game on one phone. Play it at https://el7a2.vercel.app

Everyone gets the same open question, like "Name a governorate of Egypt". You have 30 seconds to pick one answer. The rarer it is, the more points: 10, 25, 50, 75 or 100.

- **Teams:** 4 to 20 people in pairs. Whisper, agree on one answer, then every team says theirs out loud. Nobody can repeat one; if yours is taken you have 5 seconds to find another. Whoever is behind answers first.
- **Solo vs friends:** the same, but 2 to 10 people each play for themselves.
- **Just me:** type your answers and beat your best score. "Challenge a friend" makes a link with the same seven questions.

A right answer that isn't on the list gets 50 if the table agrees.

Seven questions. In between there are twists: "Take" (the best answer takes 30 points from someone, not when you play alone), "Backwards" (obvious is worth 100), "Hurry" (12 seconds) and a last question worth double.

The questions are in `cards.js`: `[question, [10 points], [25], [50], [75], [100]]`. How rare an answer is was judged by hand, not measured. Fonts: Barlow Condensed and Cairo (SIL Open Font License). There is no build step; open `index.html`.
