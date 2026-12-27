// Rating, review schedule and Woodpecker progress are never stored: they are
// recomputed from the attempt log. The log is append-only, so two devices that
// were both offline merge by simply pooling their attempts.
//
// Attempt: {id, puzzleId, ts, correct, ms, source, rating?, themes, setId?, cycle?, puzzle?}
// `puzzle` is kept on misses only, so a missed puzzle can return offline.

const DAY = 86400000;
export const REVIEW_DAYS = [1, 3, 7, 16, 35];
export const START_RATING = 1200;
export const MAX_CYCLES = 7;
export const MAX_ATTEMPT_MS = 300000; // one puzzle left open is not five hours of study

export const sortAttempts = attempts =>
  [...attempts].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));

export const expectedScore = (rating, puzzleRating) => 1 / (1 + 10 ** ((puzzleRating - rating) / 400));

export function deriveRating(attempts, start = START_RATING) {
  const seen = new Set();
  let rating = start, peak = start, rated = 0;
  const history = [];
  for (const a of sortAttempts(attempts)) {
    if (seen.has(a.puzzleId)) continue; // repeats never move the rating
    seen.add(a.puzzleId);
    if (!a.rating) continue; // game mistakes have no rating of their own
    const k = rated < 20 ? 40 : 20;
    const before = rating;
    rating = Math.max(400, rating + k * ((a.correct ? 1 : 0) - expectedScore(rating, a.rating)));
    peak = Math.max(peak, rating);
    rated++;
    history.push({ id: a.id, ts: a.ts, rating: Math.round(rating), delta: Math.round(rating) - Math.round(before) });
  }
  return { rating: Math.round(rating), peak: Math.round(peak), rated, history };
}

const TITLES = ['Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King'];
// Levels follow the best rating reached, so a bad day never demotes you.
export function levelFor(peak) {
  const index = Math.max(0, Math.floor((peak - 400) / 100));
  const name = i => `${TITLES[Math.min(TITLES.length - 1, Math.floor(i / 4))]} ${i < 24 ? (i % 4) + 1 : i - 19}`;
  return { level: index + 1, name: name(index), next: name(index + 1), floor: 400 + index * 100,
    progress: Math.min(1, Math.max(0, (peak - 400 - index * 100) / 100)), nameAt: name };
}

// Map of puzzleId -> {stage, due, puzzle, kind}. A mistake from a game starts
// due immediately; a miss is due a day later. Being right early (say, inside a
// Woodpecker cycle) doesn't skip a step.
export function deriveReviews(attempts, mistakes = [], dismissed = new Set()) {
  const reviews = new Map();
  for (const m of mistakes) {
    reviews.set(m.id, { stage: 0, due: 0, puzzle: m, kind: 'game', isNew: true, added: m.playedAt || 0 });
  }
  for (const a of sortAttempts(attempts)) {
    const r = reviews.get(a.puzzleId);
    if (!a.correct) {
      const puzzle = r?.puzzle || a.puzzle;
      if (puzzle) reviews.set(a.puzzleId, { stage: 0, due: a.ts + REVIEW_DAYS[0] * DAY, puzzle, kind: r?.kind || 'puzzle', isNew: false, added: a.ts });
    } else if (r && a.ts >= r.due) {
      // First-ever solve of a game mistake starts the ladder; later ones climb it.
      const stage = r.isNew ? 0 : r.stage + 1;
      if (stage >= REVIEW_DAYS.length) reviews.delete(a.puzzleId);
      else reviews.set(a.puzzleId, { ...r, stage, isNew: false, due: a.ts + REVIEW_DAYS[stage] * DAY });
    }
  }
  for (const id of dismissed) reviews.delete(id);
  return reviews;
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13;
  return h >>> 0;
}
// Shuffled differently each cycle, but identically on every device.
export function cycleOrder(set, cycle) {
  return set.puzzles.map(p => ({ p, h: hash(`${set.id}:${cycle}:${p.id}`) }))
    .sort((a, b) => a.h - b.h || (a.p.id < b.p.id ? -1 : 1)).map(x => x.p);
}

export function deriveSet(set, attempts) {
  const byCycle = new Map();
  for (const a of sortAttempts(attempts)) {
    if (a.setId !== set.id) continue;
    if (!byCycle.has(a.cycle)) byCycle.set(a.cycle, new Map());
    const c = byCycle.get(a.cycle);
    if (!c.has(a.puzzleId)) c.set(a.puzzleId, a);
  }
  const cycles = [];
  for (let n = 1; n <= MAX_CYCLES; n++) {
    const done = [...(byCycle.get(n)?.values() || [])];
    const ms = done.reduce((t, a) => t + Math.min(a.ms || 0, MAX_ATTEMPT_MS), 0);
    const previous = cycles[n - 2];
    cycles.push({ cycle: n, done: done.length, total: set.puzzles.length, ms,
      correct: done.filter(a => a.correct).length, complete: done.length >= set.puzzles.length,
      targetMs: previous ? previous.ms / 2 : null });
    if (!cycles[n - 1].complete) break;
  }
  const current = cycles.at(-1);
  const finished = current.complete && current.cycle === MAX_CYCLES;
  const doneIds = byCycle.get(current.cycle) || new Map();
  const remaining = finished ? [] : cycleOrder(set, current.cycle).filter(p => !doneIds.has(p.id));
  return { set, cycles, current, remaining, finished };
}

export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dayStreak(attempts, now = Date.now()) {
  const days = new Set(attempts.map(a => dayKey(a.ts)));
  const d = new Date(now);
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); // today isn't lost yet
  let n = 0;
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
export function answerStreak(attempts) {
  let n = 0;
  for (const a of sortAttempts(attempts).reverse()) { if (!a.correct) break; n++; }
  return n;
}
