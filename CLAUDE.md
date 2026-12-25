# Mahjong Mobile

Browser mahjong solitaire, installable on a phone. Personal project, publicly hosted.

- What to build: `docs/DESIGN.md`. These are the user's decisions; do not reopen or extend them.
- How to run the build: `docs/ORCHESTRATION.md`.
- YAGNI. If it is not in `docs/DESIGN.md`, do not build it.

## Tests

- Unit tests: `npm test`. Browser tests: `npm run build`, then `npm run e2e`.
- Use the defaults in `playwright.config.ts` (8 workers, service worker blocked). Do not pass `--workers` or write your own config.
  If another agent uses the port, choose a free one (`ss -ltn` lists the used ones): `E2E_PORT=4321 npm run e2e`.
- While working, run only what you changed, for example `npm run e2e -- --project=phone play -g "holder"`. Run everything once at the end.
- New browser tests: import `test` and `open` from `e2e/helpers.ts`. `open` saves the game and settings before the app loads, so do not reload for that.
  Only tests of offline use or updates set `serviceWorkers: 'allow'`.
- Check many elements in one `evaluateAll`, not in a loop with one call each.
