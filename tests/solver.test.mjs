import test from 'node:test';
import assert from 'node:assert/strict';
import { positionAt, playerColor, tryMove, needsPromotion, legalDests, solutionSan } from '../lib/solver.js';

const puzzle = { id: '0000D', fen: '5rk1/1p3ppp/pq3b2/8/8/1P1Q1N2/P4PPP/3R2K1 w - - 2 27', moves: ['d3d6', 'f8d8', 'd6d8', 'f6d8'] };

test('the opponent moves first and the player answers', () => {
  assert.equal(playerColor(puzzle), 'b');
  assert.equal(positionAt(puzzle, 1).turn(), 'b');
  const a = tryMove(puzzle, 1, 'f8d8');
  assert.deepEqual([a.correct, a.done, a.nextIndex], [true, false, 3]);
  assert.equal(tryMove(puzzle, 3, 'f6d8').done, true);
});
test('a wrong move is wrong, an illegal one is only illegal', () => {
  const wrong = tryMove(puzzle, 1, 'b6b3');
  assert.deepEqual([wrong.legal, wrong.correct, wrong.nextIndex], [true, false, 1]);
  assert.equal(tryMove(puzzle, 1, 'a1a8').legal, false);
});
test('any checkmate is accepted, not just the stored one', () => {
  const p = { fen: '6k1/5ppp/8/8/8/8/8/KQR5 b - - 0 1', moves: ['h7h6', 'c1c8'] };
  const p2 = { ...p, fen: '7k/6pp/8/8/8/8/8/KQR5 b - - 0 1', moves: ['h7h6', 'c1c8'] };
  assert.equal(tryMove(p2, 1, 'c1c8').done, true);
  const alt = { fen: '7k/8/6K1/8/8/8/8/Q6R b - - 0 1', moves: ['h8g8', 'a1a8'] };
  assert.equal(tryMove(alt, 1, 'a1g7').correct, true);
});
test('promotion must name the right piece', () => {
  const p = { fen: '7k/P7/8/8/8/8/8/K7 b - - 0 1', moves: ['h8h7', 'a7a8q'] };
  assert.equal(needsPromotion(positionAt(p, 1), 'a7', 'a8'), true);
  assert.equal(tryMove(p, 1, 'a7a8q').done, true);
  assert.equal(tryMove(p, 1, 'a7a8n').correct, false);
  assert.deepEqual(legalDests(positionAt(p, 1)).get('a7'), ['a8']);
});
test('the solution reads as normal notation', () => {
  assert.equal(solutionSan(puzzle), '27... Rd8 28. Qxd8+ Bxd8');
});
