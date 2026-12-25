# Osuka — local-first osu! training coach

> **Beta (0.4.0).** Early open-source release for Windows osu!stable. Expect bugs and incomplete coverage. For information or bug reports, DM the maintainer, **OsakaV2** ([GitHub profile](https://github.com/osakav2)). For security issues use private reporting when available. Do not include private player data in public reports.

Osuka helps rhythm-game players understand what to practise next, not just how much PP they earned. It combines locally saved score records, replay headers, and exact matching beatmaps to build an individual practice profile for osu!standard and osu!mania.

## Screenshots

Actual Osuka 0.4.0 beta desktop screens with **fictional demonstration data**. The projections are illustrative, not verified player results.

### Star-goal calculator

![Star-goal calculator with conditional estimates](docs/screenshots/progress-preview.webp)

### Progress checkpoints: 30–500 plays

![Observed and projected progression checkpoints](docs/screenshots/goal.webp)

### Personal training overview

![Personal training range and observed performance](docs/screenshots/overview-preview.webp)

### Discover practice searches

![Personalized foundation, targeted and stretch searches on the official beatmap website](docs/screenshots/discover-preview.webp)

## Features
- Read-only local score and replay history, including saved offline attempts.
- Exact beatmap-version matching by MD5, cached difficulty ratings and recorded hit-judgment accuracy.
- Explicit separation of verified local scores, unmatched chart records, imported server history, and modified or otherwise uncertain plays.
- Conservative training ranges, foundation/targeted/stretch practice bands, chart-pattern strength and weakness comparisons.
- 30, 50, 100, 150, 200, 250, 300, 350, 400, 450 and 500-play checkpoints with conditional forecasts, not guaranteed progression.
- Offline star/PP estimates using the licensed rosu-pp engine; server-confirmed PP is never replaced by an estimate.
- User-clicked practice search links to the normal osu! website. No automatic scraping or unauthorized catalog retrieval.
- Local auto-monitoring of the selected user's osu!stable files, subject to saved-file coverage.
- No telemetry, passwords, game-memory access, injecting code into the client, automating play, or uploading scores.

## How it works
1. The player selects their local stable installation or uses the detected default. Osuka reads only the known score DB, beatmap cache, saved replay headers and exact chart files.
2. Scores are filtered to the selected local player and deduplicated by replay identity, with conservative matching to the player's own imported history. Other players' records are not merged.
3. Stored hit counts supply the accuracy calculation appropriate to standard or legacy mania scoring. MD5 links a score to its exact map version; missing or changed versions are not assigned invented difficulty.
4. Saved completions are separated from fully collected attempts, because unsuccessful/discarded plays may not be saved. Recommendation bands are based on comparable observed evidence; no reliable forecast is produced with sparse or flat data.
5. Exact charts yield pattern summaries. Offline difficulty/PP calculations run in a bounded worker and are labelled estimates. Practice searches are calculated locally, then opened in the player's normal browser by the player. There is intentionally no downloaded or scraped map catalog.
6. All local analysis and history storage stay on the user's computer. Backups and imports allow the player to manage their own data.

## Supported scope and limits
- Windows x64 osu!stable desktop beta; portable Electron source can be evaluated on other desktop OSs, but not advertised until tested.
- Standard and mania key-count separation, including 1–18 keys supported by the model. Wider key counts were exercised with synthetic fixtures; real independent-player sampling is still needed.
- Unsubmitted saved scores may be available; deleted/unsaved records, other computers and complete server history may not be. Replay timing head/tail reconstruction has not passed broad validation; do not claim exact per-hit UR or LN diagnosis.
- osu!lazer's live database and its modern replay export extensions need real test fixtures; do not claim complete lazer support yet.
- No remotely fetched artwork, songs, chart archive, or third-party map catalog is redistributed. A map search link is not automated exact new-map recommendation.
- Predictions are conditional, not promises. Current samples validate specific cases, not everyone or statistically calibrated confidence.

## Build and security
Node.js 24+; install pinned dependencies (npm ci), run npm test, start with npm start, generate a Windows portable build with the repository packaging script. Verify SHA-256 checksums. The current build is unsigned; do not disable operating-system protection. Read SECURITY.md for reporting, PRIVACY.md for data practices, and the verification report for known limitations.

## Transparency
Osuka is an independent, AI-assisted project. Human direction and testing shaped the features; AI assisted code, documentation and tests. It is not affiliated with or endorsed by osu! or ppy. The osu! forum rules prohibit links to AI-assisted utilities; do not post links there. This release does not provide a service for obtaining osu! data through undocumented/private APIs.

MIT license for the contributor-owned code; upstream Electron/Chromium and rosu-pp-js notices are included with the appropriate runtime. Third-party assets and services retain their own rights.

## Getting started

1. Install Node.js 24 and Git. Clone the repository.
2. Run `npm ci`, then `npm test` and `npm start`.
3. Choose your osu!stable folder using the local import controls. Select standard or mania and the right key count. Enable local tracking if desired.
4. Check the weekly plan and use Discover links to browse new maps on osu! itself. Set a goal and review the conditional 30–500-play ladder.
5. Export your history before upgrading; the Local Lab profile directory stays the same across updates.

This beta does not support full lazer history or automated online map discovery. No guarantee of accuracy or complete security.
