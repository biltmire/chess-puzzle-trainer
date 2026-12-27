import { neon } from '@neondatabase/serverless';
import { getUser, sameOrigin } from '../lib/auth.js';
import { validItems } from '../lib/items.js';

const PAGE = 1000;

// One call both uploads new rows and returns what this device hasn't seen.
// Rows are facts and never change, except settings, where the newest edit wins.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!process.env.DATABASE_URL || !process.env.NEON_AUTH_BASE_URL) return res.status(503).json({ error: 'Sync is not configured.' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Invalid request origin.' });
  let user;
  try { user = await getUser(req); } catch { return res.status(503).json({ error: 'Account service unavailable.' }); }
  if (!user) return res.status(401).json({ error: 'Please sign in.' });
  if (req.headers['x-account-id'] !== user.id) return res.status(409).json({ error: 'Account changed. Refresh before continuing.' });

  const items = req.body?.items ?? [], cursor = Number(req.body?.cursor || 0);
  if (!validItems(items) || !Number.isSafeInteger(cursor) || cursor < 0) return res.status(400).json({ error: 'Expected { cursor, items }.' });
  try {
    const sql = neon(process.env.DATABASE_URL);
    // Postgres refuses to upsert the same key twice in one statement.
    const unique = [...new Map(items.map(i => [`${i.kind}|${i.id}`, { kind: i.kind, id: i.id, data: i.data }])).values()];
    if (unique.length) await sql`
      INSERT INTO chess_items (user_id, kind, id, data)
      SELECT ${user.id}, x.kind, x.id, x.data
      FROM jsonb_to_recordset(${JSON.stringify(unique)}::jsonb) AS x(kind text, id text, data jsonb)
      ON CONFLICT (user_id, kind, id) DO UPDATE
        SET data = EXCLUDED.data, seq = nextval('chess_items_seq')
        WHERE EXCLUDED.kind = 'settings'
          AND COALESCE((EXCLUDED.data->>'updatedAt')::bigint, 0) > COALESCE((chess_items.data->>'updatedAt')::bigint, 0)`;
    const rows = await sql`SELECT kind, id, data, seq FROM chess_items
      WHERE user_id = ${user.id} AND seq > ${cursor} ORDER BY seq LIMIT ${PAGE}`;
    return res.status(200).json({
      items: rows.map(({ kind, id, data }) => ({ kind, id, data })),
      cursor: rows.length ? Number(rows.at(-1).seq) : cursor, more: rows.length === PAGE,
    });
  } catch { return res.status(503).json({ error: 'Sync is unavailable right now.' }); }
}
