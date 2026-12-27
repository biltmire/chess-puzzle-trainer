// Turns chess.com and Lichess game records into one shape:
// {id, site, url, color, speed, playedAt, opponent, sans[], evals|null}
// evals[i] is the evaluation after ply i, in White's favour: {cp} or {mate}.
import { Chess } from 'chess.js';

export function fromLichess(game, username) {
  if (game.variant !== 'standard' || !game.moves || game.initialFen) return null;
  const me = username.toLowerCase();
  const color = game.players?.white?.user?.id === me ? 'w' : game.players?.black?.user?.id === me ? 'b' : null;
  if (!color) return null;
  const other = game.players[color === 'w' ? 'black' : 'white'];
  const sans = game.moves.split(' ');
  const evals = Array.isArray(game.analysis) && game.analysis.length >= sans.length - 1
    ? game.analysis.map(e => e.mate !== undefined ? { mate: e.mate } : { cp: e.eval ?? 0 }) : null;
  return { id: `li:${game.id}`, site: 'Lichess', url: `https://lichess.org/${game.id}`, color, speed: game.speed,
    playedAt: game.createdAt, opponent: other?.user?.name || 'Anonymous', sans, evals };
}

export function fromChesscom(game, username) {
  if (game.rules !== 'chess' || !game.pgn) return null;
  const me = username.toLowerCase();
  const color = game.white?.username?.toLowerCase() === me ? 'w' : game.black?.username?.toLowerCase() === me ? 'b' : null;
  if (!color || game.setup) return null;
  const chess = new Chess();
  try { chess.loadPgn(game.pgn); } catch { return null; }
  const id = String(game.url || '').split('/').pop();
  if (!/^\d+$/.test(id)) return null;
  return { id: `cc:${id}`, site: 'Chess.com', url: `https://www.chess.com/game/${game.time_class === 'daily' ? 'daily' : 'live'}/${id}`,
    color, speed: game.time_class, playedAt: game.end_time * 1000,
    opponent: (color === 'w' ? game.black : game.white).username, sans: chess.history(), evals: null };
}

const tooFast = speed => speed === 'bullet' || speed === 'ultraBullet';

async function ask(fetcher, body) {
  const res = await fetcher('/api/games', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Games are unavailable right now. Try again soon.');
  return data;
}

// Newest games first, skipping ones already analysed; so a second run picks up
// new games and then keeps walking back through older ones.
export async function fetchLichess(player, { known, limit, includeBullet, fetcher = fetch }) {
  const out = [];
  let until;
  for (let page = 0; page < 6 && out.length < limit; page++) {
    const { games } = await ask(fetcher, { site: 'lichess', player, until });
    for (const raw of games) {
      const g = fromLichess(raw, player);
      if (g && !known.has(g.id) && (includeBullet || !tooFast(g.speed)) && out.length < limit) out.push(g);
    }
    if (games.length < 100) break;
    until = games.at(-1).createdAt - 1;
  }
  return out;
}

export async function fetchChesscom(player, { known, limit, includeBullet, fetcher = fetch }) {
  const { months } = await ask(fetcher, { site: 'chesscom', player }), out = [];
  for (const month of months.reverse().slice(0, 24)) {
    if (out.length >= limit) break;
    for (const raw of (await ask(fetcher, { site: 'chesscom', player, month })).games.reverse()) {
      if (out.length >= limit) break;
      if ((!includeBullet && tooFast(raw.time_class)) || known.has(`cc:${String(raw.url || '').split('/').pop()}`)) continue;
      const g = fromChesscom(raw, player);
      if (g) out.push(g);
    }
  }
  return out;
}
