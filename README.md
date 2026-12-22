# Movie Night

One trip, 2–12 signed-in players, three rounds of 20 films. The site owner opens nominations and controls round starts, pauses and the reveal. Players can suggest any number of titles or skip nominations. Up to four slots per round rotate through suggestions. The rest use familiar films. Swipe left for Pass, right for Yes, or tap Fine by me. All three choices also work by tap. Vertical scrolling never submits a vote.

After 60 votes per person the host reveals five recommendations together, from hidden gems to popular favourites. The group decides whether a film is new to enough people. The first card highlights the top match. The others favor genre variety. Tap any card for cast, director, synopsis and a private explanation. Everyone can append five more films to the shared list. A player can veto one title per trip and the host can move any film to Watched together. The group chooses in person.

The ranking excludes all ballot films and every recommendation previously shown during the current reveal. Games already in the reveal stage keep their remaining picks in order and draw extras only from their existing reserve.

See [the model guide](model/DATA.md) for the offline fit, model limitations, catalog sources, licensing and rebuild instructions.

Personal similarity maps appear immediately after each ballot. Everyone can explore each other's cluster preferences after the whole round closes. The service never returns another participant's ballot.

## Host controls

Open Reset game at any stage after setup. During nominations only Hard reset applies.

- Restart current round reopens the latest 20 titles with fresh shuffles. Earlier votes and maps stay intact. Restarting after the reveal also clears the results, watched count and vetoes.
- Restart voting returns to nominations with the same group and saved nominations.
- Hard reset requires typing RESET. It removes the active game and returns the owner to setup. Site access and pre-existing development rooms remain unchanged.

Every reset advances an epoch. A browser with an older ballot must reload before making changes. The hard reset stores only the epoch to prevent stale requests from changing the next game.

## Run a local game

Use Node.js 24 and npm. The app uses built-in modules and has no package dependencies. The build script uses Bash.

```sh
git clone https://github.com/saksham9898/movie-night.git
cd movie-night
npm run dev
```

Open [the local app](http://127.0.0.1:3000) and create a group of two. Open the same address in a private window for the second player. Local development simulates identity with cookies and stores data in `local.sqlite`. Keep the development server on localhost. Restart it after editing source files to regenerate the Worker.

## Verify a change

```sh
npm test
npm run build
npm run validate
```

Tests use temporary in-memory databases. The build assembles a single Worker module in `dist/server/index.js`. Both `dist/` and `worker/index.js` are generated.

## Code guide

| Path | Purpose |
| --- | --- |
| `public/` | Ballot, swipe gestures, taste map and host controls |
| `src/game.mjs` | Voting rules, stage transitions, ranking and per-player responses |
| `src/engine.mjs` | Catalog search, similarity, adaptive ballots and group recommendations |
| `src/taste.mjs` | Clustering for taste maps |
| `src/films.psv`, `src/credits.psv` | Original stable movie IDs and display text |
| `src/site.mjs`, `drizzle/` | Worker request handling and database schema |

Keep film rows in their existing order. Saved votes refer to film indices. Changing the order requires migrating the stored IDs.

## Hosting

ChatGPT Sites hosts the app. A GitHub push alone does not publish a release. For a release, bring the reviewed source into the linked Site checkout, preserve its own `.openai/hosting.json`, run the checks and publish through Sites. The build falls back to `.openai/hosting.example.json` for local validation only.

The hosted Worker uses the `DB` binding for D1, the `MOVIE_HOST_EMAIL` secret for initial host setup and the signed-in identity supplied by Sites. Keep actual settings, invitation links and voter data out of Git.

## Imported Site versions

Each link identifies the corresponding source snapshot in this repository. The generated Worker for each snapshot was checked against its original build. GitHub commit IDs differ because deployment settings and generated files were excluded.

| Version | Changes |
| --- | --- |
| [v1](https://github.com/saksham9898/movie-night/commit/81b5ba1910b0ed009bf4d427fe685bf949258a47) | Start the shared ballot and recommendation engine |
| [v2](https://github.com/saksham9898/movie-night/commit/a612485e5cbc3803bc9bf2a030de31d85494f979) | Add nomination queues, custom titles and late joins |
| [v3](https://github.com/saksham9898/movie-night/commit/6d8c1de95fbb946b63dcff44e8d7a7a2960777e0) | Support two-person groups |
| [v4](https://github.com/saksham9898/movie-night/commit/8d8025e53284370ccf54a44c2eff43bfbccf036e) | Introduce single-trip host controls, swipe cards and 3D taste maps |
| [v5](https://github.com/saksham9898/movie-night/commit/e591e2d3a293a09357d52c4f34ab5c1eb9327f73) | Add host resets and reject stale votes after a restart |
| [v6](https://github.com/saksham9898/movie-night/commit/8ab24b3ae9f65cc740ea95dabf46f8d24b59c5d5) | Select movies directly on the map with touch or keyboard |
| [v7](https://github.com/saksham9898/movie-night/commit/f762435cdf7ac8ff8b29566f705cc446a8c7ff8a) | Show titles for the selected movie and its nearest connections |
