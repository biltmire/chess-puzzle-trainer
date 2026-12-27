import { neon } from '@neondatabase/serverless';
import { sameOrigin } from '../lib/auth.js';
import { puzzleQuery } from '../lib/items.js';

// Open to guests: these puzzles are public data. Read-only.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Invalid request origin.' });
  if (!process.env.DATABASE_URL) return res.status(503).json({ error: 'Puzzles are not configured.' });
  const q = puzzleQuery(req.body);
  if (!q) return res.status(400).json({ error: 'Expected { rating, count }.' });
  try {
    const sql = neon(process.env.DATABASE_URL);
    let rows = [];
    // Widen the band only when a narrow one can't fill the request.
    for (const span of [100, 250, 600]) {
      rows = await sql`SELECT id, fen, moves, rating, themes FROM chess_puzzles
        WHERE rating BETWEEN ${q.rating - span} AND ${q.rating + span}
          AND (${q.theme}::text IS NULL OR themes @> ARRAY[${q.theme}::text])
          AND NOT (id = ANY(${q.exclude}::text[]))
        ORDER BY random() LIMIT ${q.count}`;
      if (rows.length >= q.count) break;
    }
    return res.status(200).json({ puzzles: rows.map(r => ({ ...r, moves: r.moves.split(' ') })) });
  } catch { return res.status(503).json({ error: 'Puzzles are unavailable right now.' }); }
}
