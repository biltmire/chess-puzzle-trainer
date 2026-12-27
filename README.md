# Chess puzzle trainer

Short puzzle sessions built on the Woodpecker method, your missed puzzles, and the mistakes in your own chess.com and Lichess games. Built for a phone, between sets.

## How training works

**Train** picks the next puzzle in this order:

1. Mistakes that are due, up to 10 a day, of which at most 3 are new ones from your games.
2. The current Woodpecker set, up to your daily number (10 by default).
3. Puzzles on your weakest themes.

- **Woodpecker set:** 100 puzzles near your rating, repeated for up to 7 cycles in a new order each time. The target is half the previous cycle's solving time. The clock runs only while a puzzle is on screen and waiting for you, and stops at 5 minutes a puzzle.
- **Mistakes** return after 1, 3, 7, 16 and 35 days. Another miss starts the schedule again. A hint counts as a miss.
- **Rating** moves on the first attempt at a puzzle only. Levels follow your best rating, so they never drop.
- **Weak themes** compare your results with what your rating predicts for each puzzle, and add the mistakes from your games.
- **Radar** (Progress page) groups the themes into 8 areas. The dashed ring is what your rating predicts, so a dent inward is an area to work on.

## Finding mistakes in your games

`lib/detect.js` looks for moves that gave up at least 15 points of winning chances in a position that was still playable. It uses Lichess's own evaluations when a game has them, and otherwise Stockfish in the browser. The position becomes a puzzle only if the best move beats the second best by at least 15 points at a deeper search.

Both sites refuse game requests from clients that don't name themselves, and browsers can't set that name, so `api/games.js` fetches public games on the page's behalf.

## Structure

- `src/`: one file per screen, plus storage, sound and the engine worker. `build.mjs` bundles it into `dist/`.
- `lib/`: the rules, with no DOM or network. Covered by `tests/`.
- `api/`: Vercel functions for accounts, puzzles, games and sync.
- `server.mjs`: the same thing for local use.

Progress is a log of attempts. Rating, reviews and cycle progress are always recomputed from it (`lib/derive.js`), so two devices that were both offline merge without losing anything. Everything is saved on the device first and uploaded when signed in and online. A service worker lets the app open with no signal.

## Running it

```
npm install
curl -LO https://database.lichess.org/lichess_db_puzzle.csv.zst
zstd -dc lichess_db_puzzle.csv.zst | npm run puzzles:select
npm run dev        # http://localhost:8000
npm test
```

Without a database, local puzzles come from `.data/puzzles.ndjson` and sign-in is unavailable. With `DATABASE_URL` in `.env.local`, `npm run puzzles:seed` creates the tables and loads the puzzles. See `.env.example` for the other settings.

Pushing to `main` runs the tests and deploys. The workflow needs the repository secrets `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` and `VERCEL_TOKEN`.

## Licence

GPL-3.0-or-later, because it includes chessground and Stockfish.js. Puzzles are from the Lichess database (CC0).
