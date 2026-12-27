import { model } from './model.js';
import { dayKey } from '../lib/derive.js';
import { $, esc, duration, plural } from './util.js';

export function renderProgress() {
  const m = model(), week = m.attempts.filter(a => a.ts > Date.now() - 7 * 86400000);
  const right = week.filter(a => a.correct).length;
  // One point per day, at that day's final rating.
  const points = [...new Map(m.rating.history.map(h => [dayKey(h.ts), h])).values()].slice(-120);
  const shown = m.themes.filter(t => t.n || t.gameMistakes), longest = Math.max(1, ...(m.setState?.cycles.map(c => c.ms) || []));
  $('progressView').innerHTML = `
    <h1 class="big">Progress</h1>
    <div class="panel"><p>${week.length ? `${plural(week.length, 'puzzle')} in the last 7 days, ${Math.round(right / week.length * 100)}% right first time.` : 'No puzzles in the last 7 days.'}</p></div>
    <div class="panel"><h2>Puzzle rating</h2>${points.length > 1 ? '<div class="chart" id="ratingChart"></div>' : '<p class="muted">Your rating line starts after two days of puzzles.</p>'}</div>
    ${m.setState ? `<div class="panel"><h2>Time per Woodpecker cycle</h2><div class="bars">${m.setState.cycles.map(c => `<div><span>Cycle ${c.cycle}</span><b style="width:${c.ms / longest * 100}%"></b><span>${duration(c.ms)}</span></div>`).join('')}</div>
      <p class="muted small">${m.setState.cycles.map(c => `Cycle ${c.cycle}: ${c.correct} of ${c.done} right${c.complete ? '' : ' so far'}`).join('. ')}.${m.setState.current.targetMs ? ` This cycle's target is ${duration(m.setState.current.targetMs)}.` : ''}</p></div>` : ''}
    <div class="panel"><h2>Themes, weakest first</h2>${shown.length ? `<table><thead><tr><th>Theme</th><th>Right</th><th>Seen</th><th>Avg time</th><th>In games</th></tr></thead><tbody>
      ${shown.map(t => `<tr><td>${esc(t.label)}</td><td>${t.accuracy === null ? 'n/a' : `${t.accuracy}%`}</td><td>${t.n}</td><td>${t.avgMs === null ? 'n/a' : duration(t.avgMs)}</td><td>${t.gameMistakes}</td></tr>`).join('')}</tbody></table>
      <p class="muted small">Ranked by results against the puzzles' difficulty, first attempts only, plus mistakes in your games.</p>` : '<p class="muted">Solve a few puzzles to see your themes.</p>'}</div>`;
  if (points.length > 1) drawRating($('ratingChart'), points);
}
function drawRating(host, points) {
  const W = 560, H = 200, L = 40, R = 44, T = 26, B = 24;
  const values = points.map(p => p.rating), low = Math.floor((Math.min(...values) - 10) / 50) * 50, high = Math.ceil((Math.max(...values) + 10) / 50) * 50;
  const t0 = points[0].ts, t1 = points.at(-1).ts;
  const x = p => L + (p.ts - t0) / (t1 - t0) * (W - L - R), y = v => T + (high - v) / (high - low) * (H - T - B);
  const date = ts => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), last = points.at(-1);
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Puzzle rating from ${values[0]} on ${date(t0)} to ${last.rating} on ${date(t1)}">
    ${[low, (low + high) / 2, high].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#4b4843"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    <text x="${L}" y="${H - 4}">${date(t0)}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${date(t1)}</text>
    <polyline points="${points.map(p => `${x(p)},${y(p.rating)}`).join(' ')}" fill="none" stroke="#81b64c" stroke-width="2" stroke-linejoin="round"/>
    <text x="${x(last) + 9}" y="${y(last.rating) + 4}" style="fill:#f4f2ee;font-weight:700">${last.rating}</text>
    <circle id="chartDot" r="5" cx="${x(last)}" cy="${y(last.rating)}" fill="#81b64c" stroke="#312e2b" stroke-width="2"/></svg><div class="tip hidden"></div>`;
  const svg = host.firstElementChild, tip = host.lastElementChild, dot = host.querySelector('#chartDot');
  const at = p => { dot.setAttribute('cx', x(p)); dot.setAttribute('cy', y(p.rating)); };
  svg.addEventListener('pointermove', e => {
    const box = svg.getBoundingClientRect(), px = (e.clientX - box.left) / box.width * W;
    const p = points.reduce((a, b) => Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a);
    at(p); tip.textContent = `${date(p.ts)}: ${p.rating}`; tip.style.left = `${Math.min(86, Math.max(14, x(p) / W * 100))}%`; tip.classList.remove('hidden');
  });
  svg.addEventListener('pointerleave', () => { at(last); tip.classList.add('hidden'); });
}
