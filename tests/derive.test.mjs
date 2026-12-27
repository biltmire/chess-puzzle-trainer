import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveRating, deriveReviews, deriveSet, cycleOrder, dayStreak, levelFor, MAX_CYCLES } from '../lib/derive.js';
import { nextItem, areaStats, AREAS, THEMES, themeStats, weakThemes, NEW_MISTAKES_PER_DAY } from '../lib/picks.js';

const DAY = 86400000, T = new Date(2026, 5, 10, 12).getTime();
let n = 0;
const at = (puzzleId, ts, correct, extra = {}) => ({ id: `a${n++}`, puzzleId, ts, correct, ms: 10000, source: 'theme', themes: [], ...extra });
const P = id => ({ id, fen: '', moves: [], themes: [] });

test('rating moves on first attempts only, whatever order they arrive in', () => {
  const log = [at('x', T, true, { rating: 1200 }), at('x', T + 1, false, { rating: 1200 }), at('y', T + 2, false, { rating: 1200 })];
  const r = deriveRating(log, 1200);
  assert.equal(r.rated, 2); assert.equal(r.history[0].rating, 1220);
  assert.deepEqual(deriveRating([...log].reverse(), 1200), r);
  assert.equal(deriveRating([at('game', T, false)], 1200).rating, 1200);
});
test('levels follow the peak', () => {
  assert.equal(levelFor(1249).floor, 1200); assert.equal(levelFor(1249).level, 9);
  assert.ok(levelFor(3500).name);
});
test('a miss returns after 1, 3, 7, 16 and 35 days, then retires', () => {
  const log = [at('x', T, false, { puzzle: P('x') })];
  let ts = T;
  for (const gap of [1, 3, 7, 16, 35]) {
    assert.equal(deriveReviews(log).get('x').due, ts + gap * DAY);
    ts += gap * DAY; log.push(at('x', ts, true));
  }
  assert.equal(deriveReviews(log).has('x'), false);
});
test('another miss restarts the schedule; an early solve does not skip ahead', () => {
  const log = [at('x', T, false, { puzzle: P('x') }), at('x', T + 1000, true)];
  assert.equal(deriveReviews(log).get('x').stage, 0);
  log.push(at('x', T + DAY, true), at('x', T + 4 * DAY, false, { puzzle: P('x') }));
  const r = deriveReviews(log).get('x');
  assert.deepEqual([r.stage, r.due], [0, T + 5 * DAY]);
});
test('game mistakes are due at once, and dismissing removes them', () => {
  assert.equal(deriveReviews([], [P('g')]).get('g').due, 0);
  assert.equal(deriveReviews([at('g', T, true)], [P('g')]).get('g').due, T + DAY);
  assert.equal(deriveReviews([], [P('g')], new Set(['g'])).size, 0);
});

const set = { id: 's', puzzles: ['a', 'b', 'c', 'd', 'e'].map(P) };
const solve = (cycle, ids, ms) => ids.map((id, i) => at(id, T + cycle * DAY + i, true, { setId: 's', cycle, ms, source: 'set' }));
test('cycles advance when every puzzle is done, and aim for half the time', () => {
  const log = solve(1, ['a', 'b', 'c', 'd'], 10000);
  assert.equal(deriveSet(set, log).remaining[0].id, 'e');
  log.push(...solve(1, ['e'], 10000));
  const s = deriveSet(set, log);
  assert.deepEqual([s.current.cycle, s.current.targetMs, s.remaining.length], [2, 25000, 5]);
});
test('a puzzle done twice in a cycle counts once, and seven cycles finish', () => {
  assert.equal(deriveSet(set, [...solve(1, ['a'], 1), ...solve(1, ['a'], 1)]).current.done, 1);
  const log = [];
  for (let c = 1; c <= MAX_CYCLES; c++) log.push(...solve(c, ['a', 'b', 'c', 'd', 'e'], 5));
  const s = deriveSet(set, log);
  assert.deepEqual([s.finished, s.remaining.length, s.cycles.length], [true, 0, 7]);
});
test('order is stable within a cycle and keeps every puzzle', () => {
  assert.deepEqual(cycleOrder(set, 2), cycleOrder(set, 2));
  assert.equal(new Set(cycleOrder(set, 3).map(p => p.id)).size, 5);
});
test('the streak survives until today is over', () => {
  const log = [at('a', T - DAY, true), at('b', T - 2 * DAY, true)];
  assert.equal(dayStreak(log, T), 2); assert.equal(dayStreak(log, T + DAY), 0);
});

test('training goes mistakes, then today\'s set, then themes', () => {
  const setState = deriveSet(set, []), base = { attempts: [], setState, themeQueue: [P('t')], setPerDay: 2, now: T };
  assert.equal(nextItem({ ...base, reviews: deriveReviews([], [P('g')]) }).source, 'review');
  assert.equal(nextItem({ ...base, reviews: new Map() }).source, 'set');
  const done = [at('q', T, true, { source: 'set' }), at('r', T, true, { source: 'set' })];
  assert.equal(nextItem({ ...base, attempts: done, reviews: new Map() }).source, 'theme');
  assert.equal(nextItem({ ...base, attempts: done, reviews: new Map(), themeQueue: [] }).source, 'set');
});
test('a big import introduces only a few new mistakes a day', () => {
  const mistakes = Array.from({ length: 20 }, (_, i) => P(`g${i}`)), log = [];
  let served = 0;
  for (; served < 20; served++) {
    const item = nextItem({ reviews: deriveReviews(log, mistakes), attempts: log, setState: null, now: T + served });
    if (!item) break;
    log.push(at(item.puzzle.id, T + served, true, { source: 'review', isNew: item.isNew }));
  }
  assert.equal(served, NEW_MISTAKES_PER_DAY);
});
test('weak themes are the ones below expectation', () => {
  const log = [];
  for (let i = 0; i < 10; i++) log.push(at(`f${i}`, T + i, false, { rating: 1200, themes: ['fork'] }), at(`p${i}`, T + i, true, { rating: 1200, themes: ['pin'] }));
  assert.deepEqual(weakThemes(themeStats(log, 1200)).map(t => t.theme), ['fork']);
});
test('radar areas dip where results trail the rating, counting a puzzle once', () => {
  const log = [];
  for (let i = 0; i < 10; i++) log.push(at(`f${i}`, T + i, false, { rating: 1200, themes: ['fork', 'doubleCheck'] }), at(`p${i}`, T + i, true, { rating: 1200, themes: ['pin'] }));
  const areas = Object.fromEntries(areaStats(log, 1200, [], [{ theme: 'fork', label: 'Forks' }]).map(a => [a.key, a]));
  assert.equal(areas.double.n, 10); assert.ok(areas.double.score < 50); assert.ok(areas.lines.score > 50);
  assert.equal(areas.endgames.score, null); assert.deepEqual(areas.double.working, ['Forks']);
});
test('every drilled theme belongs to exactly one radar area', () => {
  const placed = Object.values(AREAS).flatMap(a => a.themes);
  assert.deepEqual([...placed].sort(), Object.keys(THEMES).filter(t => t !== 'opening' && t !== 'middlegame').sort());
});
