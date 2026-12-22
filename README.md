# Movie Night

One trip, 2–12 signed-in players, three rounds of 20 films. The site owner opens nominations and controls round starts, pauses and the reveal. Each player can nominate one catalog title before the first round. The recommendation model runs automatically. Fewest passes wins, followed by most yes votes, fewest previous views, then title. Each player has one veto during the reveal.

Personal similarity maps appear immediately after each ballot. Everyone can explore each other's cluster preferences after the whole round closes. The service never returns another participant's ballot.

The Sites runtime provides signed-in identity. Configure MOVIE_HOST_EMAIL as a secret matching the site owner's login for initial setup. The single trip uses the main record in DB. Previous development rooms remain untouched and inaccessible from the app.

Run npm test for the in-memory test suite, npm run dev for local development with browser-based mock users, and npm run build followed by npm run validate for the Worker artifact.

## Host controls

Open Reset game at any stage after setup. During nominations only Hard reset applies.

- Restart current round reopens the latest 20 titles with fresh shuffles. Earlier votes and maps stay intact. Restarting after the reveal also clears the results, watched count and vetoes.
- Restart voting returns to nominations with the same group and saved nominations.
- Hard reset requires typing RESET. It removes the active game and returns the owner to setup. Site access and pre-existing development rooms remain unchanged.

Every reset advances an epoch. A browser with an older ballot must reload before making changes. The hard reset stores only the epoch to prevent stale requests from changing the next game.
