import { settings } from './store.js';
import { isStreakMilestone } from '../lib/streaks.js';

// Synthesised, so there are no audio files to load. Created on first use
// because browsers only allow sound after a tap.
let ctx = null;
function play(notes, { type = 'triangle', gain = 0.1 } = {}) {
  if (!settings().sound) return;
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    for (const [freq, start, dur] of notes) {
      const osc = ctx.createOscillator(), env = ctx.createGain();
      osc.type = type; osc.frequency.setValueAtTime(freq, now + start);
      env.gain.setValueAtTime(0.0001, now + start);
      env.gain.exponentialRampToValueAtTime(gain, now + start + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(env).connect(ctx.destination);
      osc.start(now + start); osc.stop(now + start + dur + 0.03);
    }
  } catch { /* no audio device */ }
}
export const cues = {
  move: () => play([[240, 0, 0.06]], { gain: 0.09 }),
  correct: () => play([[659, 0, 0.12], [880, 0.075, 0.2]]),
  wrong: () => play([[210, 0, 0.16], [168, 0.09, 0.24]], { type: 'sine', gain: 0.075 }),
  milestone: () => play([[659, 0, 0.1], [880, 0.085, 0.1], [1175, 0.17, 0.32]], { gain: 0.11 }),
};
export function reactTo(correct, streak) {
  if (!correct) return cues.wrong();
  if (!isStreakMilestone(streak)) return cues.correct();
  cues.milestone(); celebrate();
}
export function celebrate(pieces = 18) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const host = document.getElementById('celebration');
  const colors = ['#81b64c', '#e6b450', '#ebecd0', '#5aa7d6'];
  for (let i = 0; i < pieces; i++) {
    const s = document.createElement('span');
    s.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % 4]};animation-duration:${1.1 + Math.random() * 0.8}s;animation-delay:${Math.random() * 0.25}s`;
    host.appendChild(s); setTimeout(() => s.remove(), 2400);
  }
}
