# Notes on Solid Chess

What is specific to this app. The rules that all our forks share are in
[AGENTS.md](AGENTS.md).

- **Upstream:** [pheyvaer/solid-chess](https://github.com/pheyvaer/solid-chess),
  not changed since March 2019. Its
  [interaction-with-pods.md](https://github.com/pheyvaer/solid-chess/blob/master/interaction-with-pods.md)
  explains how it invited an opponent through the inbox of their pod.
- **Live site:** <https://solid-chess.pondersource.com>, published on every push
  to `master` (`.github/workflows/pages.yml`). The Pages source of the
  repository has to be "GitHub Actions".

## Code

`lib/game.js` (the rules, and what a link may change) and `lib/storage.js` (the
remoteStorage.js data module, `/chess/games/<id>`) are the same as `src/game.js`
and `src/storage.js` in [pondersource/chess](https://github.com/pondersource/chess).
Change both. `web-app/index.js` is the page, `lib/chessboard.js` the board.

There is no Atomic version of this app: the one of pondersource/chess has the
same games.

## Checks

Use Node.js 22 and `npm ci`.

- `npm test` for the rules
- `npx playwright install chromium`, then `npm run test:browser` for the page
  with a local remoteStorage server
- `npm run build`
