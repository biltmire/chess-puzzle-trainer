// One recomputed view of the player, shared by every screen.
import { all, settings, local, put } from './store.js';
import { deriveRating, deriveReviews, deriveSet, dayStreak, answerStreak, levelFor, START_RATING } from '../lib/derive.js';
import { themeStats, weakThemes, dueReviews, nextItem } from '../lib/picks.js';
import { uid } from './util.js';

export function model() {
  const attempts = all('attempt'), s = settings();
  const dismissed = new Set(all('dismiss').map(d => d.puzzleId));
  const mistakes = all('mistake').filter(m => !dismissed.has(m.id));
  const rating = deriveRating(attempts, s.startRating || START_RATING);
  const set = all('set').sort((a, b) => b.createdAt - a.createdAt)[0];
  const reviews = deriveReviews(attempts, mistakes, dismissed);
  const themes = themeStats(attempts, rating.rating, mistakes);
  return { attempts, settings: s, mistakes, rating, reviews, themes, weak: weakThemes(themes), level: levelFor(rating.peak),
    setState: set ? deriveSet(set, attempts) : null, due: dueReviews(reviews, attempts), days: dayStreak(attempts), streak: answerStreak(attempts) };
}
export const pick = (m, mode) => nextItem({ mode, reviews: m.reviews, attempts: m.attempts, setState: m.setState,
  themeQueue: local.themeQueue, setPerDay: m.settings.setPerDay });

export async function fetchPuzzles(body) {
  let res;
  try { res = await fetch('/api/puzzles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) }); }
  catch { throw new Error('No connection. New puzzles need the internet; saved ones still work.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Puzzles are unavailable right now.');
  return data.puzzles;
}
export async function createSet(size, startRating) {
  const m = model(), rating = startRating || m.rating.rating;
  const exclude = [...m.attempts.map(a => a.puzzleId)].filter(id => id.length <= 12).slice(-5000);
  const puzzles = await fetchPuzzles({ rating, count: size, exclude });
  if (puzzles.length < 5) throw new Error('Not enough new puzzles near your rating.');
  const id = uid();
  put('set', id, { id, createdAt: Date.now(), rating, puzzles });
}
// Keeps a stock of theme puzzles on the device, so a dead spot doesn't stop you.
let filling = null;
export function fillThemeQueue() {
  filling ||= (async () => {
    const m = model(), seen = new Set(m.attempts.map(a => a.puzzleId));
    const inSet = new Set(m.setState?.set.puzzles.map(p => p.id));
    const queue = local.themeQueue.filter(p => !seen.has(p.id));
    if (queue.length >= 12) return;
    const exclude = [...seen, ...inSet, ...queue.map(p => p.id)].filter(id => id.length <= 12).slice(-5000);
    const wanted = m.weak.length ? m.weak.map(w => w.theme) : [null];
    const found = await Promise.all(wanted.map(theme => fetchPuzzles({ rating: m.rating.rating, theme, exclude, count: Math.ceil(30 / wanted.length) })
      .then(ps => ps.map(p => ({ ...p, drill: theme })))));
    const ids = new Set(queue.map(p => p.id));
    for (let i = 0; i < 30; i++) for (const list of found) if (list[i] && !ids.has(list[i].id)) { ids.add(list[i].id); queue.push(list[i]); }
    local.themeQueue = queue;
  })().finally(() => { filling = null; });
  return filling;
}
