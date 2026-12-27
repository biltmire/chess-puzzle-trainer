// Picks ~50,000 well-tested puzzles from the Lichess database, spread evenly
// over ratings and, within each rating band, over themes.
// Usage: zstd -dc lichess_db_puzzle.csv.zst | node scripts/select-puzzles.mjs
import readline from 'node:readline';
import { mkdirSync, writeFileSync } from 'node:fs';
import { THEMES } from '../lib/picks.js';

const TOTAL = 50000, LOW = 600, HIGH = 2800, WIDTH = 100, POOL = 15000;
const bands = Array.from({ length: (HIGH - LOW) / WIDTH }, () => ({ seen: 0, pool: [] }));
let read = 0;
for await (const line of readline.createInterface({ input: process.stdin })) {
  if (!read++) continue; // header
  const [id, fen, moves, rating, rd, popularity, plays, themes] = line.split(',');
  const band = bands[Math.floor((rating - LOW) / WIDTH)];
  if (!band || +rd > 90 || +popularity < 85 || +plays < 300) continue;
  const row = { id, fen, moves, rating: +rating, themes: themes.split(' ') };
  // Reservoir sampling: every eligible puzzle has the same chance.
  band.seen++;
  if (band.pool.length < POOL) band.pool.push(row);
  else { const j = Math.floor(Math.random() * band.seen); if (j < POOL) band.pool[j] = row; }
}
const perBand = Math.ceil(TOTAL / bands.length), out = [];
for (const { pool } of bands) {
  const queues = Object.keys(THEMES).map(t => pool.filter(p => p.themes.includes(t)));
  const used = new Set();
  let progressed = true;
  while (used.size < perBand && progressed) {
    progressed = false;
    for (const q of queues) {
      let p;
      while ((p = q.pop()) && used.has(p.id));
      if (p && used.size < perBand) { used.add(p.id); out.push(p); progressed = true; }
    }
  }
}
mkdirSync('.data', { recursive: true });
writeFileSync('.data/puzzles.ndjson', out.map(p => JSON.stringify(p)).join('\n') + '\n');
console.log(`Read ${read - 1} puzzles, kept ${out.length}.`);
console.log(bands.map((b, i) => `${LOW + i * WIDTH}: ${b.seen} eligible`).join('\n'));
