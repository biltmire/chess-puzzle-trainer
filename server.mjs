// Local dev server. With DATABASE_URL it runs the real API handlers; without
// it, puzzles come from .data/puzzles.ndjson and accounts are unavailable.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import authHandler from './api/auth.js';
import puzzlesHandler from './api/puzzles.js';
import gamesHandler from './api/games.js';
import syncHandler from './api/sync.js';
import { puzzleQuery } from './lib/items.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');
const port = Number(process.env.PORT || 8000);
process.env.APP_ORIGIN ||= `http://localhost:${port}`;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };

let bank;
function localPuzzles(req, res) {
  const q = puzzleQuery(req.body);
  if (!q) return res.status(400).json({ error: 'Expected { rating, count }.' });
  const file = path.join(root, '.data', 'puzzles.ndjson');
  if (!fs.existsSync(file)) return res.status(503).json({ error: 'No local puzzles. Run npm run puzzles:select first.' });
  bank ||= fs.readFileSync(file, 'utf8').trim().split('\n').map(l => { const p = JSON.parse(l); return { ...p, moves: p.moves.split(' ') }; });
  const skip = new Set(q.exclude);
  let found = [];
  for (const span of [100, 250, 600]) {
    found = bank.filter(p => Math.abs(p.rating - q.rating) <= span && (!q.theme || p.themes.includes(q.theme)) && !skip.has(p.id));
    if (found.length >= q.count) break;
  }
  return res.status(200).json({ puzzles: found.map(p => [Math.random(), p]).sort((a, b) => a[0] - b[0]).slice(0, q.count).map(x => x[1]) });
}

http.createServer(async (req, res) => {
  res.status = code => { res.statusCode = code; return res; };
  res.json = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
  res.send = data => res.end(data);
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      let raw = '';
      for await (const chunk of req) { raw += chunk; if (raw.length > 4_500_000) return res.status(413).end(); }
      try { req.body = raw ? JSON.parse(raw) : undefined; } catch { return res.status(400).json({ error: 'Invalid JSON.' }); }
      if (url.pathname.startsWith('/api/auth/')) return await authHandler(req, res);
      if (url.pathname === '/api/puzzles') return await (process.env.DATABASE_URL ? puzzlesHandler : localPuzzles)(req, res);
      if (url.pathname === '/api/games') return await gamesHandler(req, res);
      if (url.pathname === '/api/sync') return await syncHandler(req, res);
      return res.status(404).end();
    }
    const file = path.join(dist, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.status(404).end();
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  } catch { res.status(503).json({ error: 'Service unavailable.' }); }
}).listen(port, '127.0.0.1', () => console.log(`Chess puzzles: http://localhost:${port}`));
