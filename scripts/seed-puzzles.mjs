// Creates the tables and loads .data/puzzles.ndjson. Safe to run again.
import { readFileSync } from 'node:fs';
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL in .env.local first.');
const sql = neon(process.env.DATABASE_URL);
const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
for (const statement of schema.split(';').map(s => s.trim()).filter(Boolean)) await sql.query(statement);
const rows = readFileSync(new URL('../.data/puzzles.ndjson', import.meta.url), 'utf8').trim().split('\n');
for (let i = 0; i < rows.length; i += 2000) {
  await sql`INSERT INTO chess_puzzles (id, fen, moves, rating, themes)
    SELECT x.id, x.fen, x.moves, x.rating, x.themes
    FROM jsonb_to_recordset(${`[${rows.slice(i, i + 2000).join(',')}]`}::jsonb)
      AS x(id text, fen text, moves text, rating int, themes text[])
    ON CONFLICT (id) DO NOTHING`;
  process.stdout.write(`\r${Math.min(rows.length, i + 2000)} / ${rows.length}`);
}
console.log(`\nIn the database: ${(await sql`SELECT count(*)::int AS n FROM chess_puzzles`)[0].n}`);
