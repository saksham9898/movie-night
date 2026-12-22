# Movie Night

Create a trip with 3–12 friends including the host. Share the trip URL with everyone after granting site access. Each person opens it in their own browser and uses that browser to resume. The host waits for everyone, checks any desired nominations have been submitted, then opens the shared ballot.

The catalog contains 112 hand-tagged movies. Each voter can nominate one. Distinct nominations go first, then host seeds fill the remaining slots in catalog order. Two more batches of 20 are generated from completed ballots. The last voter triggers the next round. A pass on a rewatch can be excluded from taste learning. All passes still count in final selection. Fewest passes wins, then most yes votes, then fewest previous views, then title. Each player can permanently skip one revealed pick. Only the host marks movies watched.

## Development
Use Node 24. Run npm test and npm run dev from the project root. The local server uses local.sqlite, independent of deployed data. The web client is public/index.html. Edit src/game.mjs for scoring, rules or API changes. Scripts assemble the catalog and HTML into worker/index.js. Avoid editing that generated file. Production uses D1 and optimistic concurrency, with schema in drizzle. Never commit runtime records or invite URLs.

## Recommendation model
Use IDF-weighted cosine on theme/style tags and Jaccard on genres, directors and optional company labels. Channel weights are 25/30/15/20/10 percent. Unknown company information gives no bonus. Each voter contributes mean nearest three likes minus half mean nearest three dislikes. Group score is mean minus half a standard deviation. Quality and novelty priors default to neutral pending reliable data. Greedy selection discounts overlap with the current batch and gives the last two slots an extra penalty for familiarity. No learned embeddings or live title search in this version. Keep film order stable for existing trips. Migrate to stable external IDs before refreshing the catalog.
