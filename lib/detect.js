// Finds the moments in a game worth practising. `analyse(fen, {multipv, depth})`
// is injected (Stockfish in the browser, a stub in tests) and resolves to lines
// ordered best first, scored for the side to move: [{cp|mate, pv:[uci]}].
import { Chess } from 'chess.js';
import { parseUci, toUci } from './solver.js';

export const DROP = 15;        // win% thrown away: roughly what Lichess calls a blunder
export const CLEAR_GAP = 15;   // how much better the best move must be than the next
export const STILL_PLAYABLE = 40;
const MAX_PLAYER_MOVES = 3;
export const SCAN_DEPTH = 11, VERIFY_DEPTH = 16;

export function winPct(score) {
  if (score.mate !== undefined) return score.mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1);
}
const flip = s => s.mate !== undefined ? { mate: -s.mate } : { cp: -s.cp };

// A finished position has no engine line; score it directly for the side to move.
async function lines(chess, analyse, options) {
  if (chess.isCheckmate()) return [{ mate: -1, pv: [] }];
  if (chess.isDraw() || chess.isStalemate()) return [{ cp: 0, pv: [] }];
  return analyse(chess.fen(), options);
}
// One legal move is no puzzle, so a missing second line never counts as "clear".
export function clearlyBest(found) {
  return found.length >= 2 && !!found[0].pv?.length && winPct(found[0]) - winPct(found[1]) >= CLEAR_GAP;
}

export async function findMistakes(game, analyse, { onProgress, cancelled = () => false } = {}) {
  const chess = new Chess();
  const plies = [];
  for (const san of game.sans) {
    const before = chess.fen();
    const move = chess.move(san);
    plies.push({ before, after: chess.fen(), uci: toUci(move), san: move.san, color: move.color });
  }
  const cache = new Map();
  // Win% for the player in the position after `i` plies.
  const pctAfter = async i => {
    if (i === 0) return 50;
    if (cache.has(i)) return cache.get(i);
    let pct;
    const known = game.evals?.[i - 1];
    if (known) pct = winPct(game.color === 'w' ? known : flip(known));
    else {
      const pos = new Chess(plies[i - 1].after);
      const [top] = await lines(pos, analyse, { multipv: 1, depth: SCAN_DEPTH });
      pct = winPct(pos.turn() === game.color ? top : flip(top));
    }
    cache.set(i, pct);
    return pct;
  };

  const mistakes = [];
  for (let i = 1; i < plies.length; i++) {
    if (cancelled()) return null;
    onProgress?.(i / plies.length);
    if (plies[i].color !== game.color) continue;
    const before = await pctAfter(i), after = await pctAfter(i + 1);
    if (before < STILL_PLAYABLE || before - after < DROP) continue;
    const puzzle = await buildPuzzle(game, plies, i, analyse);
    if (puzzle) mistakes.push(puzzle);
  }
  return mistakes;
}

async function buildPuzzle(game, plies, i, analyse) {
  const pos = new Chess(plies[i].before);
  const solution = [];
  let first = null;
  while (solution.length < MAX_PLAYER_MOVES * 2 - 1) {
    const found = await lines(pos, analyse, { multipv: 2, depth: VERIFY_DEPTH });
    if (!clearlyBest(found)) break;
    if (!first) {
      // The deeper look has to agree that the move played was wrong.
      if (found[0].pv[0] === plies[i].uci || winPct(found[0]) < STILL_PLAYABLE) return null;
      first = found[0];
    }
    const best = found[0].pv[0], reply = found[0].pv[1];
    pos.move(parseUci(best)); solution.push(best);
    if (pos.isGameOver() || !reply) break;
    pos.move(parseUci(reply)); solution.push(reply);
  }
  if (!first) return null;
  if (solution.length % 2 === 0) solution.pop(); // end on the player's move
  return {
    id: `${game.id}:${i}`, fen: plies[i - 1].before, moves: [plies[i - 1].uci, ...solution],
    themes: tagThemes(plies[i].before, solution, first, i),
    played: plies[i].san, url: game.url, site: game.site, opponent: game.opponent, playedAt: game.playedAt,
  };
}

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

// Uses Lichess's theme names, so a weakness in your games can be drilled with
// puzzles of the same theme. Only motifs that can be checked simply are tagged.
export function tagThemes(fen, solution, score, ply) {
  const chess = new Chess(fen);
  const themes = [];
  const pieces = chess.board().flat().filter(p => p && p.type !== 'k' && p.type !== 'p');
  if (pieces.length <= 6) {
    themes.push('endgame');
    const kinds = new Set(pieces.map(p => p.type));
    if (!kinds.size) themes.push('pawnEndgame');
    else if (kinds.size === 1) themes.push({ r: 'rookEndgame', b: 'bishopEndgame', n: 'knightEndgame', q: 'queenEndgame' }[[...kinds][0]]);
  } else themes.push(ply < 20 ? 'opening' : 'middlegame');

  const me = chess.turn(), them = me === 'w' ? 'b' : 'w';
  if (score.mate > 0) { themes.push('mate'); if (score.mate <= 5) themes.push(`mateIn${score.mate}`); }
  const target = chess.get(solution[0].slice(2, 4));
  if (target && target.type !== 'p' && !chess.attackers(solution[0].slice(2, 4), them).length) themes.push('hangingPiece');
  if (solution.some((uci, i) => i % 2 === 0 && uci[4])) themes.push('promotion');

  const move = chess.move(parseUci(solution[0]));
  if (score.mate === undefined) {
    const mover = VALUE[chess.get(move.to).type];
    const hit = chess.board().flat().filter(p => p && p.color === them && p.type !== 'p'
      && chess.attackers(p.square, me).includes(move.to)
      && (VALUE[p.type] > mover || !chess.attackers(p.square, them).length));
    if (hit.length >= 2) themes.push('fork');
  }
  return themes;
}
