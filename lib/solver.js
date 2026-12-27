// Puzzle play, with no DOM. A puzzle is Lichess-shaped: `fen` is the position
// BEFORE the opponent's move, moves[0] is that move, and the player answers
// from moves[1]. Puzzles made from your own games use the same shape.
import { Chess } from 'chess.js';

export function parseUci(uci) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci[4] ? { promotion: uci[4] } : {}) };
}
export function toUci(move) { return move.from + move.to + (move.promotion || ''); }

// Position after the first `index` moves.
export function positionAt(puzzle, index) {
  const chess = new Chess(puzzle.fen);
  for (const uci of puzzle.moves.slice(0, index)) chess.move(parseUci(uci));
  return chess;
}
export function playerColor(puzzle) {
  return puzzle.fen.split(' ')[1] === 'w' ? 'b' : 'w';
}
export function legalDests(chess) {
  const dests = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    if (!dests.get(m.from).includes(m.to)) dests.get(m.from).push(m.to);
  }
  return dests;
}
export function needsPromotion(chess, from, to) {
  return chess.moves({ verbose: true }).some(m => m.from === from && m.to === to && m.promotion);
}

// `index` is the solution move the player is answering (1, 3, 5...).
// Any checkmate is right, even when the stored solution mates differently.
export function tryMove(puzzle, index, uci) {
  const chess = positionAt(puzzle, index);
  let move;
  try { move = chess.move(parseUci(uci)); } catch { return { legal: false }; }
  if (chess.isCheckmate()) return { legal: true, correct: true, done: true, nextIndex: puzzle.moves.length, san: move.san };
  if (uci !== puzzle.moves[index]) return { legal: true, correct: false, done: false, nextIndex: index, san: move.san };
  const done = index + 1 >= puzzle.moves.length;
  return { legal: true, correct: true, done, nextIndex: done ? puzzle.moves.length : index + 2, san: move.san };
}

export function solutionSan(puzzle) {
  const chess = positionAt(puzzle, 1);
  let out = '';
  for (const uci of puzzle.moves.slice(1)) {
    const white = chess.turn() === 'w', no = chess.moveNumber();
    const move = chess.move(parseUci(uci));
    out += `${out ? ' ' : ''}${white ? `${no}. ` : out ? '' : `${no}... `}${move.san}`;
  }
  return out;
}
