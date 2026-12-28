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

`lib/game.js` (the rules, and what a link may change), `lib/storage.js` (the
remoteStorage.js data module, `/chess/games/<id>`) and `lib/live.js` (moves that
arrive by themselves) are the same as the files in `src/` of
[pondersource/chess](https://github.com/pondersource/chess).
Change both. `web-app/index.js` is the page, `lib/chessboard.js` the board.

There is no Atomic version of this app: the one of pondersource/chess has the
same games.

The vendored `remotestoragejs` is a build of
[pondersource/remotestorage.js#18](https://github.com/pondersource/remotestorage.js/pull/18)
(commit 33370fc, `npm run build:all`): our all-backends build plus reading each
other's shared documents. Replace it with a release once that is merged.

## Checks

Use Node.js 22 and `npm ci`.

- `npm test` for the rules
- `npx playwright install chromium`, then `npm run test:browser` for the page
  with a local remoteStorage server. `test/stub.spec.js` replaces rs.js with
  [test/rs-stub](test/rs-stub/README.md); `test/web.spec.js` uses the real one.
  `npx playwright test stub.spec` runs only the first
- `npm run build`
