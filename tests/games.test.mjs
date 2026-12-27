import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { fromLichess, fromChesscom, fetchLichess } from '../lib/games.js';
import { findMistakes, tagThemes, winPct, clearlyBest } from '../lib/detect.js';
import { tryMove } from '../lib/solver.js';
import { trimGame } from '../api/games.js';
import { validItems, puzzleQuery } from '../lib/items.js';

const li = (id, extra = {}) => ({ id, variant: 'standard', speed: 'blitz', createdAt: 1000, moves: 'e4 e5',
  players: { white: { user: { id: 'me', name: 'Me' } }, black: { user: { id: 'you', name: 'You' } } }, ...extra });

test('Lichess games keep their evaluations and find your colour', () => {
  const g = fromLichess(li('g', { analysis: [{ eval: 20 }, { mate: -2 }] }), 'ME');
  assert.deepEqual([g.color, g.opponent, g.evals], ['w', 'You', [{ cp: 20 }, { mate: -2 }]]);
  assert.equal(fromLichess(li('g', { variant: 'chess960' }), 'me'), null);
});
test('Chess.com games are read from PGN, clocks and all', () => {
  const g = fromChesscom(trimGame({ rules: 'chess', url: 'https://www.chess.com/game/live/42', time_class: 'rapid', end_time: 5, white: { username: 'You' }, black: { username: 'Me' },
    pgn: '[Event "Live Chess"]\n\n1. e4 {[%clk 0:09:59]} 1... e5 {[%clk 0:09:58]} 2. Nf3 {[%clk 0:09:57]} 1-0' }), 'me');
  assert.deepEqual([g.id, g.color, g.sans, g.playedAt], ['cc:42', 'b', ['e4', 'e5', 'Nf3'], 5000]);
});
test('syncing skips known games and bullet', async () => {
  const body = [li('old'), li('fast', { speed: 'bullet' }), li('new')];
  const got = await fetchLichess('me', { known: new Set(['li:old']), limit: 5, fetcher: async () => ({ ok: true, status: 200, json: async () => ({ games: body }) }) });
  assert.deepEqual(got.map(g => g.id), ['li:new']);
});
test('a move is only "clearly best" against a real alternative', () => {
  assert.equal(clearlyBest([{ cp: 500, pv: ['a'] }, { cp: 0, pv: ['b'] }]), true);
  assert.equal(clearlyBest([{ cp: 500, pv: ['a'] }, { cp: 450, pv: ['b'] }]), false);
  assert.equal(clearlyBest([{ cp: 500, pv: ['a'] }]), false);
  assert.ok(Math.abs(winPct({ cp: 0 }) - 50) < 1e-9);
});
test('a missed mate in one becomes a playable puzzle', async () => {
  // 1.e4 e5 2.Bc4 Nc6 3.Qh5 Nf6 and White plays 4.d3 instead of Qxf7#.
  const game = { id: 'li:g', site: 'Lichess', url: 'u', color: 'w', opponent: 'You', playedAt: 1, evals: null, sans: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'd3', 'Nxh5'] };
  const analyse = async fen => {
    const c = new Chess(fen);
    const mate = c.moves({ verbose: true }).find(m => m.san.endsWith('#'));
    if (mate) return [{ mate: 1, pv: [mate.from + mate.to] }, { cp: 0, pv: ['d2d3'] }];
    const queenGone = !c.board().flat().some(p => p?.type === 'q' && p.color === 'w') || fen.includes('3P4');
    return [{ cp: (queenGone ? -900 : 20) * (c.turn() === 'w' ? 1 : -1), pv: [] }];
  };
  const [m, ...rest] = await findMistakes(game, analyse);
  assert.equal(rest.length, 0);
  assert.deepEqual([m.id, m.moves, m.played], ['li:g:6', ['g8f6', 'h5f7'], 'd3']);
  assert.ok(m.themes.includes('mateIn1'));
  assert.equal(tryMove(m, 1, 'h5f7').done, true);
});
test('simple motifs are tagged', () => {
  assert.ok(tagThemes('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', ['d5c7'], { cp: 500 }, 60).includes('fork'));
  assert.ok(tagThemes('4k3/8/8/3r4/8/8/3R4/4K3 w - - 0 1', ['d2d5'], { cp: 500 }, 60).includes('hangingPiece'));
});
test('API input is checked', () => {
  assert.equal(validItems([{ kind: 'attempt', id: 'x', data: {} }]), true);
  assert.equal(validItems([{ kind: 'nope', id: 'x', data: {} }]), false);
  assert.equal(puzzleQuery({ rating: 'x', count: 1 }), null);
  assert.deepEqual(puzzleQuery({ rating: 9999, count: 9999, theme: "x'; drop" }), { rating: 2800, count: 300, theme: null, exclude: [] });
});
test('Chess.com games from a set-up position are skipped', () => {
  const g = trimGame({ rules: 'chess', url: 'x/1', white: { username: 'me' }, black: { username: 'you' }, pgn: '[SetUp "1"]\n[FEN "8/8"]\n\n1. e4 1-0' });
  assert.equal(fromChesscom(g, 'me'), null);
});
