import { sameOrigin } from '../lib/auth.js';

// Both sites turn away game requests that don't name their client, and browsers
// can't set that name. So their public APIs are read here, identified honestly.
// Only one player's public games can be requested.
const HEADERS = { 'User-Agent': 'chess-puzzle-trainer/1.0' };
export function trimGame(g) {
  return { url: g.url, rules: g.rules, time_class: g.time_class, end_time: g.end_time,
    white: { username: g.white?.username }, black: { username: g.black?.username },
    // Clocks and headers are most of a PGN; a busy month would exceed the response limit.
    setup: /\[SetUp "1"\]/.test(g.pgn || ''), pgn: String(g.pgn || '').replace(/^\[.*\]$/gm, '').replace(/\{[^}]*\}/g, '').replace(/\d+\.\.\./g, '').replace(/\s+/g, ' ').trim() };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed.' }); }
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Invalid request origin.' });
  const { site, month, until } = req.body || {}, player = String(req.body?.player || '').toLowerCase();
  if (!['chesscom', 'lichess'].includes(site) || !/^[a-z0-9_-]{1,40}$/.test(player)
    || (month !== undefined && !/^\d{4}\/\d{2}$/.test(month)) || (until !== undefined && !Number.isSafeInteger(until))) {
    return res.status(400).json({ error: 'Check the username.' });
  }
  const name = site === 'lichess' ? 'Lichess' : 'Chess.com';
  const url = site === 'lichess' ? `https://lichess.org/api/games/user/${player}?max=100&evals=true&moves=true${until ? `&until=${until}` : ''}`
    : `https://api.chess.com/pub/player/${player}/games/${month || 'archives'}`;
  try {
    const upstream = await fetch(url, { headers: { ...HEADERS, Accept: site === 'lichess' ? 'application/x-ndjson' : 'application/json' }, signal: AbortSignal.timeout(45000) });
    if (upstream.status === 404) return res.status(404).json({ error: `${name} has no player called ${player}.` });
    if (upstream.status === 429) return res.status(429).json({ error: `${name} asked us to slow down. Try again in a minute.` });
    if (!upstream.ok) return res.status(502).json({ error: `${name} refused the request. Try again later.` });
    if (site === 'lichess') return res.status(200).json({ games: (await upstream.text()).split('\n').filter(Boolean).map(l => JSON.parse(l)) });
    const data = await upstream.json();
    return res.status(200).json(month ? { games: (data.games || []).filter(g => g.rules === 'chess' && g.pgn).map(trimGame) }
      : { months: (data.archives || []).map(u => u.split('/').slice(-2).join('/')) });
  } catch { return res.status(502).json({ error: `${name} did not answer. Try again soon.` }); }
}
