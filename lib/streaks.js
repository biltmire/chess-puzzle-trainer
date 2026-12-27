// Tiers for a run of correct answers. Pure, so the thresholds are one obvious
// table rather than conditionals scattered through the render code.
//
// The tiers are deliberately close together at the bottom: the first bit of
// feedback should arrive at 2, while a run is still fragile and worth
// protecting, not at 10 when it's already going well.
export const STREAK_TIERS = [
  { min: 20, name: 'legendary', emoji: '⚡', label: 'unstoppable' },
  { min: 10, name: 'hot', emoji: '🔥', label: 'on fire' },
  { min: 5, name: 'warm', emoji: '🔥', label: 'rolling' },
  { min: 2, name: 'building', emoji: '✨', label: 'in a row' },
];

export function streakTier(streak) {
  return STREAK_TIERS.find(tier => streak >= tier.min) || null;
}

// Every fifth correct answer in a row is worth a moment. Milestones stay on a
// flat interval rather than growing, so a long run keeps paying out.
export function isStreakMilestone(streak) {
  return streak >= 5 && streak % 5 === 0;
}

// What to say at the end of a session. Ordered best-first; the first match
// wins, so a flawless session is never described as merely "solid".
export function sessionVerdict({ correct, total, bestStreak = 0 }) {
  if (!total) return { headline: 'Session complete', note: '', celebrate: false };
  const accuracy = Math.round((correct / total) * 100);
  const streakNote = bestStreak >= 5 ? ` Best run: ${bestStreak} in a row.` : '';
  if (accuracy === 100) return { headline: 'Perfect session', accuracy, celebrate: true, note: `All ${total} correct.${streakNote}` };
  if (accuracy >= 80) return { headline: 'Strong session', accuracy, celebrate: true, note: `${correct} of ${total} correct.${streakNote}` };
  if (accuracy >= 60) return { headline: 'Session complete', accuracy, celebrate: false, note: `${correct} of ${total} correct.${streakNote}` };
  return { headline: 'Session complete', accuracy, celebrate: false, note: `${correct} of ${total} correct — the ones you missed will come back.` };
}
