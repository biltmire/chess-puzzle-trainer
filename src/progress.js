import { model } from './model.js';
import { dayKey, START_RATING } from '../lib/derive.js';
import { areaStats } from '../lib/picks.js';
import { $, esc, duration, plural } from './util.js';

export function renderProgress() {
  const m = model(), week = m.attempts.filter(a => a.ts > Date.now() - 7 * 86400000);
  const right = week.filter(a => a.correct).length;
  const points = ratingPoints(m);
  const shown = m.themes.filter(t => t.n || t.gameMistakes), longest = Math.max(1, ...(m.setState?.cycles.map(c => c.ms) || []));
  const areas = areaStats(m.attempts, m.rating.rating, m.mistakes, m.weak);
  $('progressView').innerHTML = `
    <h1 class="big">Progress</h1>
    <div class="panel"><p>${week.length ? `${plural(week.length, 'puzzle')} in the last 7 days, ${Math.round(right / week.length * 100)}% right first time.` : 'No puzzles in the last 7 days.'}</p></div>
    <div class="panel"><h2>Where you need work</h2>${areas.some(a => a.score !== null) ? '<div class="chart radar" id="radar"></div>' : '<p class="muted">Solve a few puzzles or sync your games to see your shape.</p>'}</div>
    <div class="panel"><h2>Puzzle rating</h2>${points.length > 1 ? '<div class="chart" id="ratingChart"></div>' : '<p class="muted">Solve a puzzle to start your rating line.</p>'}</div>
    ${m.setState ? `<div class="panel"><h2>Time per Woodpecker cycle</h2><div class="bars">${m.setState.cycles.map(c => `<div><span>Cycle ${c.cycle}</span><b style="width:${c.ms / longest * 100}%"></b><span>${duration(c.ms)}</span></div>`).join('')}</div>
      <p class="muted small">${m.setState.cycles.map(c => `Cycle ${c.cycle}: ${c.correct} of ${c.done} right${c.complete ? '' : ' so far'}`).join('. ')}.${m.setState.current.targetMs ? ` This cycle's target is ${duration(m.setState.current.targetMs)}.` : ''}</p></div>` : ''}
    <div class="panel"><h2>Themes, weakest first</h2>${shown.length ? `<table><thead><tr><th>Theme</th><th>Right</th><th>Seen</th><th>Avg time</th><th>In games</th></tr></thead><tbody>
      ${shown.map(t => `<tr><td>${esc(t.label)}</td><td>${t.accuracy === null ? 'n/a' : `${t.accuracy}%`}</td><td>${t.n}</td><td>${t.avgMs === null ? 'n/a' : duration(t.avgMs)}</td><td>${t.gameMistakes}</td></tr>`).join('')}</tbody></table>
      <p class="muted small">Ranked by results against the puzzles' difficulty, first attempts only, plus mistakes in your games.</p>` : '<p class="muted">Solve a few puzzles to see your themes.</p>'}</div>`;
  if ($('radar')) drawRadar($('radar'), areas);
  if (points.length > 1) drawRating($('ratingChart'), points);
}
// Puzzle by puzzle for the first week, so there is a line from the start; then
// one point per day, at that day's final rating, spaced by date.
function ratingPoints(m) {
  const { history } = m.rating;
  if (!history.length) return [];
  const days = [...new Map(history.map(h => [dayKey(h.ts), h])).values()];
  if (days.length >= 7) return days.slice(-365).map(h => ({ ts: h.ts, rating: h.rating, x: h.ts }));
  return [{ ts: history[0].ts, rating: m.settings.startRating || START_RATING, x: 0, name: 'Start' },
    ...history.map((h, i) => ({ ts: h.ts, rating: h.rating, x: i + 1, name: `Puzzle ${i + 1}` }))];
}
function drawRating(host, points) {
  const W = 360, H = 190, L = 34, R = 38, T = 32, B = 24;
  const values = points.map(p => p.rating), low = Math.floor((Math.min(...values) - 10) / 50) * 50, high = Math.ceil((Math.max(...values) + 10) / 50) * 50;
  const t0 = points[0].ts, t1 = points.at(-1).ts;
  const x = p => L + (p.x - points[0].x) / (points.at(-1).x - points[0].x) * (W - L - R), y = v => T + (high - v) / (high - low) * (H - T - B);
  const date = ts => new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), last = points.at(-1);
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Puzzle rating from ${values[0]} on ${date(t0)} to ${last.rating} on ${date(t1)}">
    ${[low, (low + high) / 2, high].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#4b4843"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('')}
    <text x="${L}" y="${H - 4}">${points[0].name || date(t0)}</text><text x="${W - R}" y="${H - 4}" text-anchor="end">${last.name || date(t1)}</text>
    <polyline points="${points.map(p => `${x(p)},${y(p.rating)}`).join(' ')}" fill="none" stroke="#81b64c" stroke-width="2" stroke-linejoin="round"/>
    <text x="${x(last) + 9}" y="${y(last.rating) + 4}" style="fill:#f4f2ee;font-weight:700">${last.rating}</text>
    <circle id="chartDot" r="5" cx="${x(last)}" cy="${y(last.rating)}" fill="#81b64c" stroke="#312e2b" stroke-width="2"/></svg><div class="tip hidden"></div>`;
  const svg = host.firstElementChild, tip = host.lastElementChild, dot = host.querySelector('#chartDot');
  const at = p => { dot.setAttribute('cx', x(p)); dot.setAttribute('cy', y(p.rating)); };
  svg.addEventListener('pointermove', e => {
    const box = svg.getBoundingClientRect(), px = (e.clientX - box.left) / box.width * W;
    const p = points.reduce((a, b) => Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a);
    at(p); tip.textContent = `${p.name ? `${p.name}, ` : ''}${date(p.ts)}: ${p.rating}`; const pct = x(p) / W * 100; tip.style.left = `${pct}%`; tip.style.transform = `translateX(-${pct}%)`; tip.classList.remove('hidden');
  });
  svg.addEventListener('pointerleave', () => { at(last); tip.classList.add('hidden'); });
}
function drawRadar(host, areas) {
  const W = 360, H = 300, CX = W / 2, CY = H / 2, R = 98;
  const at = (i, value) => { const a = i / areas.length * 2 * Math.PI - Math.PI / 2; return [CX + Math.cos(a) * R * value / 100, CY + Math.sin(a) * R * value / 100]; };
  const ring = value => areas.map((_, i) => at(i, value).join()).join(' ');
  const value = a => a.score ?? 50; // no data yet sits on the expected ring, drawn hollow
  const known = areas.filter(a => a.score !== null), working = areas.filter(a => a.working.length);
  const weakest = working.length ? working : known;
  const start = areas.indexOf(weakest.reduce((a, b) => value(b) < value(a) ? b : a));
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Skill areas compared with your rating">
    ${[25, 75, 100].map(v => `<polygon points="${ring(v)}" fill="none" stroke="#4b4843"/>`).join('')}
    ${areas.map((_, i) => { const [x, y] = at(i, 100); return `<line x1="${CX}" y1="${CY}" x2="${x}" y2="${y}" stroke="#4b4843"/>`; }).join('')}
    <polygon points="${areas.map((a, i) => at(i, value(a)).join()).join(' ')}" fill="#81b64c" fill-opacity=".28" stroke="#81b64c" stroke-width="2" stroke-linejoin="round"/>
    <polygon points="${ring(50)}" fill="none" stroke="#f4f2ee" stroke-width="1.5" stroke-dasharray="4 4"/>
    ${areas.map((a, i) => { const [x, y] = at(i, value(a)), [lx, ly] = at(i, 116), side = Math.abs(lx - CX) < 5 ? 'middle' : lx > CX ? 'start' : 'end';
      return `<g class="axis${a.working.length ? ' working' : ''}" data-i="${i}" tabindex="0" role="button" aria-label="${esc(summary(a))}">
        <circle cx="${x}" cy="${y}" r="16" fill="transparent"/><rect x="${side === 'middle' ? lx - 50 : side === 'start' ? lx - 4 : lx - 92}" y="${ly - 20}" width="${side === 'middle' ? 100 : 96}" height="40" fill="transparent"/>
        <circle class="dot" cx="${x}" cy="${y}" r="4.5" fill="${a.score === null ? '#312e2b' : '#81b64c'}" stroke="${a.score === null ? '#b5b0a8' : '#312e2b'}" stroke-width="2"/>
        <text x="${lx}" y="${ly + (a.working.length ? -2 : 4)}" text-anchor="${side}">${esc(a.label)}</text>${a.working.length ? `<text class="tag" x="${lx}" y="${ly + 12}" text-anchor="${side}">working on</text>` : ''}</g>`; }).join('')}
    </svg><p id="radarDetail" role="status"></p>
    <p class="muted small">The dashed ring is what your rating predicts. Inside it needs work; outside it is a strength. A hollow dot has no results yet. Tap an area for details.</p>`;
  const select = i => {
    host.querySelectorAll('.axis').forEach((g, k) => g.classList.toggle('selected', k === i));
    host.querySelector('#radarDetail').textContent = summary(areas[i]);
  };
  host.querySelectorAll('.axis').forEach((g, i) => {
    g.addEventListener('click', () => select(i)); g.addEventListener('pointerenter', () => select(i)); g.addEventListener('focus', () => select(i));
  });
  select(start);
}
function summary(a) {
  if (a.score === null) return `${a.label}: nothing seen yet.`;
  const verdict = a.score < 47 ? 'below what your rating predicts' : a.score > 53 ? 'above what your rating predicts' : 'about what your rating predicts';
  return `${a.label}: ${verdict}. ${a.n ? `${a.accuracy}% right over ${plural(a.n, 'puzzle')}` : 'No puzzles yet'}, ${plural(a.gameMistakes, 'mistake')} in your games.${a.working.length ? ` Working on ${a.working.join(', ').toLowerCase()}.` : ''}`;
}
