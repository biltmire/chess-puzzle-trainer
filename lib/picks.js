// What to serve next, and which themes count as weak.
import { dayKey, expectedScore } from './derive.js';

export const NEW_MISTAKES_PER_DAY = 3; // a big import must not bury the Woodpecker set
export const REVIEWS_PER_DAY = 10;

export const THEMES = {
  fork: 'Forks', pin: 'Pins', skewer: 'Skewers', discoveredAttack: 'Discovered attacks', doubleCheck: 'Double checks',
  hangingPiece: 'Hanging pieces', trappedPiece: 'Trapped pieces', sacrifice: 'Sacrifices', deflection: 'Deflections',
  attraction: 'Attractions', capturingDefender: 'Removing the defender', interference: 'Interference', clearance: 'Clearances',
  intermezzo: 'In-between moves', quietMove: 'Quiet moves', defensiveMove: 'Defensive moves', xRayAttack: 'X-ray attacks',
  zugzwang: 'Zugzwang', advancedPawn: 'Advanced pawns', promotion: 'Promotions', exposedKing: 'Exposed kings',
  kingsideAttack: 'Kingside attacks', backRankMate: 'Back-rank mates', smotheredMate: 'Smothered mates',
  mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', mateIn3: 'Mate in 3',
  opening: 'Openings', middlegame: 'Middlegames',
  pawnEndgame: 'Pawn endgames', rookEndgame: 'Rook endgames', bishopEndgame: 'Bishop endgames',
  knightEndgame: 'Knight endgames', queenEndgame: 'Queen endgames',
};
// Phases describe nearly every puzzle, so they are shown but never drilled.
const NOT_DRILLED = new Set(['opening', 'middlegame']);

// The radar's axes. Few and fixed, so the shape can be compared week to week.
export const AREAS = {
  double: { label: 'Double attacks', themes: ['fork', 'doubleCheck', 'discoveredAttack'] },
  lines: { label: 'Pins and lines', themes: ['pin', 'skewer', 'xRayAttack'] },
  loose: { label: 'Loose pieces', themes: ['hangingPiece', 'trappedPiece'] },
  lures: { label: 'Sacrifices', themes: ['sacrifice', 'attraction', 'deflection', 'capturingDefender', 'interference', 'clearance'] },
  king: { label: 'King attacks', themes: ['mateIn1', 'mateIn2', 'mateIn3', 'backRankMate', 'smotheredMate', 'kingsideAttack', 'exposedKing'] },
  quiet: { label: 'Quiet moves', themes: ['quietMove', 'defensiveMove', 'intermezzo', 'zugzwang'] },
  pawns: { label: 'Pawn play', themes: ['advancedPawn', 'promotion'] },
  endgames: { label: 'Endgames', themes: ['pawnEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame'] },
};
// 50 means "as your rating predicts"; lower needs work. A puzzle counts once
// per area, however many of the area's themes it has.
export function areaStats(attempts, rating, mistakes = [], weak = []) {
  const areasOf = item => ({ ...item, themes: Object.keys(AREAS).filter(k => AREAS[k].themes.some(t => item.themes?.includes(t))) });
  const labels = Object.fromEntries(Object.entries(AREAS).map(([k, a]) => [k, a.label]));
  const found = new Map(themeStats(attempts.map(areasOf), rating, mistakes.map(areasOf), labels).map(s => [s.theme, s]));
  return Object.entries(AREAS).map(([key, a]) => {
    const s = found.get(key);
    return { key, label: a.label, n: s?.n || 0, accuracy: s?.accuracy ?? null, gameMistakes: s?.gameMistakes || 0,
      score: s ? Math.min(100, Math.max(0, Math.round(50 - s.weakness * 100))) : null,
      working: weak.filter(w => a.themes.includes(w.theme)).map(w => w.label) };
  });
}

// Compares results with what your rating predicted, so hard puzzles don't make
// a theme look weak. The +4 shrinks small samples toward "nothing to see".
export function themeStats(attempts, rating, mistakes = [], names = THEMES) {
  const stats = new Map();
  const get = t => stats.get(t) || stats.set(t, { theme: t, label: names[t], n: 0, correct: 0, ms: 0, residual: 0, gameMistakes: 0 }).get(t);
  const seen = new Set();
  for (const a of [...attempts].sort((x, y) => x.ts - y.ts)) {
    if (seen.has(a.puzzleId)) continue;
    seen.add(a.puzzleId);
    for (const t of a.themes || []) if (names[t]) {
      const s = get(t);
      s.n++; s.correct += a.correct ? 1 : 0; s.ms += Math.min(a.ms || 0, 300000);
      s.residual += (a.correct ? 1 : 0) - (a.rating ? expectedScore(rating, a.rating) : 0.5);
    }
  }
  for (const m of mistakes) for (const t of m.themes || []) if (names[t]) {
    const s = get(t); s.gameMistakes++; s.residual -= 0.5;
  }
  return [...stats.values()].map(s => ({ ...s,
    accuracy: s.n ? Math.round(s.correct / s.n * 100) : null, avgMs: s.n ? s.ms / s.n : null,
    weakness: -s.residual / (s.n + s.gameMistakes + 4) })).sort((a, b) => b.weakness - a.weakness);
}
export function weakThemes(stats, count = 3) {
  return stats.filter(s => !NOT_DRILLED.has(s.theme) && s.n + s.gameMistakes >= 3 && s.weakness > 0.03).slice(0, count);
}

export function dueReviews(reviews, attempts, now = Date.now()) {
  const today = dayKey(now);
  const reviewedToday = attempts.filter(a => a.source === 'review' && dayKey(a.ts) === today);
  const firstSeen = new Map();
  for (const a of attempts) firstSeen.set(a.puzzleId, Math.min(firstSeen.get(a.puzzleId) ?? Infinity, a.ts));
  const newToday = reviewedToday.filter(a => a.isNew && dayKey(firstSeen.get(a.puzzleId)) === today).length;
  const due = [...reviews.values()].filter(r => r.due <= now);
  const old = due.filter(r => !r.isNew).sort((a, b) => a.due - b.due);
  const fresh = due.filter(r => r.isNew).sort((a, b) => b.added - a.added).slice(0, Math.max(0, NEW_MISTAKES_PER_DAY - newToday));
  return { today: [...old, ...fresh].slice(0, Math.max(0, REVIEWS_PER_DAY - reviewedToday.length)), allDue: due.length };
}

// mode: 'auto' follows the plan; the others are chosen from the home screen.
export function nextItem({ mode = 'auto', reviews, attempts, setState, themeQueue = [], setPerDay = 10, now = Date.now() }) {
  const today = dayKey(now);
  const seen = new Set(attempts.map(a => a.puzzleId));
  const review = () => {
    const pool = mode === 'review' ? [...reviews.values()].filter(r => r.due <= now).sort((a, b) => a.isNew - b.isNew || a.due - b.due || b.added - a.added) : dueReviews(reviews, attempts, now).today;
    return pool[0] && { source: 'review', puzzle: pool[0].puzzle, isNew: pool[0].isNew, stage: pool[0].stage };
  };
  const wood = () => setState?.remaining.length ? { source: 'set', puzzle: setState.remaining[0], setId: setState.set.id, cycle: setState.current.cycle } : null;
  const theme = () => { const p = themeQueue.find(q => !seen.has(q.id)); return p ? { source: 'theme', puzzle: p } : null; };
  if (mode === 'review') return review() || null;
  if (mode === 'set') return wood();
  if (mode === 'theme') return theme();
  const setToday = attempts.filter(a => a.source === 'set' && dayKey(a.ts) === today).length;
  return review() || (setToday < setPerDay ? wood() : null) || theme() || wood();
}
