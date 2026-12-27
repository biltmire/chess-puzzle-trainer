import { all, putMany, settings, saveSettings, getAccount } from './store.js';
import { fetchLichess, fetchChesscom } from '../lib/games.js';
import { findMistakes } from '../lib/detect.js';
import { THEMES } from '../lib/picks.js';
import { model } from './model.js';
import { analyse, stopEngine } from './engine.js';
import { $, esc, plural } from './util.js';

const PER_SITE = 25;
let job = null; // {text, progress, cancelled}
let message = '';

export function renderGames(train) {
  const host = $('gamesView');
  // A redraw while someone is typing would throw away their text.
  if (host.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const s = settings(), m = model(), games = all('game').length;
  host.innerHTML = `
    <h1 class="big">My games</h1>
    <div class="panel"><p>Your games are checked for moments where one clear move was missed. Those become puzzles.</p>
      <form id="gamesForm">
        <label>Chess.com username<input id="chesscomName" value="${esc(s.chesscom)}" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="40" /></label>
        <label>Lichess username<input id="lichessName" value="${esc(s.lichess)}" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="40" /></label>
        <label class="check"><input type="checkbox" id="bullet" ${s.includeBullet ? 'checked' : ''} />Include bullet games</label>
        ${job ? `<div class="meter"><div id="jobMeter" style="width:${job.progress * 100}%"></div></div><p id="jobText" role="status">${esc(job.text)}</p><button type="button" id="stopJob" class="secondary">Stop</button>`
          : `<button class="primary">Sync games</button>`}
      </form>
      <p class="muted small" role="status">${esc(message) || `${plural(games, 'game')} checked so far. Each sync takes up to ${PER_SITE} per site, newest first. Keep this page open while it runs; a laptop is quickest.`}</p>
    </div>
    ${m.mistakes.length ? `<div class="panel"><div class="row"><h2>${plural(m.mistakes.length, 'mistake')} to learn from</h2><button class="secondary" id="trainMistakes">Practise</button></div><div>
      ${m.mistakes.sort((a, b) => b.playedAt - a.playedAt).slice(0, 30).map(x => `<div class="mistake"><div><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.opponent)}</a>
        <p class="muted small">${esc(x.site)}, ${new Date(x.playedAt).toLocaleDateString()}</p></div><p class="muted small">${esc(x.themes.filter(t => THEMES[t]).map(t => THEMES[t]).join(', '))}</p></div>`).join('')}</div></div>` : ''}`;
  $('gamesForm').addEventListener('submit', e => { e.preventDefault(); run(train); });
  $('stopJob')?.addEventListener('click', () => { if (job) { job.cancelled = true; job.text = 'Stopping…'; $('jobText').textContent = job.text; } });
  $('trainMistakes')?.addEventListener('click', () => train('review'));
}
async function run(train) {
  if (job) return;
  const chesscom = $('chesscomName').value.trim(), lichess = $('lichessName').value.trim(), includeBullet = $('bullet').checked;
  document.activeElement?.blur();
  if (!chesscom && !lichess) { message = 'Enter at least one username.'; return renderGames(train); }
  saveSettings({ chesscom, lichess, includeBullet });
  const mine = job = { text: 'Fetching games…', progress: 0, cancelled: false }, owner = getAccount()?.id;
  message = ''; renderGames(train);
  const errors = [];
  let checked = 0, found = 0, lock = null;
  try {
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    const known = new Set(all('game').map(g => g.id)), options = { known, limit: PER_SITE, includeBullet };
    const games = (await Promise.all([[lichess, fetchLichess], [chesscom, fetchChesscom]].map(([name, get]) =>
      name ? get(name, options).catch(error => { errors.push(error instanceof TypeError ? 'Could not reach one of the sites. Check your connection.' : error.message); return []; }) : [])))
      .flat().sort((a, b) => b.playedAt - a.playedAt);
    for (const [i, game] of games.entries()) {
      if (mine.cancelled) break;
      const tick = part => { mine.progress = (i + part) / games.length; mine.text = `Checking game ${i + 1} of ${games.length}. ${plural(found, 'mistake')} found.`;
        if ($('jobMeter') && !mine.cancelled) { $('jobMeter').style.width = `${mine.progress * 100}%`; $('jobText').textContent = mine.text; } };
      tick(0);
      const mistakes = await findMistakes(game, analyse, { onProgress: tick, cancelled: () => mine.cancelled });
      if (!mistakes) break;
      if (getAccount()?.id !== owner) { errors.push('The account changed, so checking stopped.'); break; }
      found += mistakes.length; checked++;
      // Saved game by game, so stopping early loses nothing.
      putMany([...mistakes.map(x => ({ kind: 'mistake', id: x.id, data: x })), { kind: 'game', id: game.id, data: { id: game.id, playedAt: game.playedAt } }]);
    }
    message = !checked && !errors.length && !mine.cancelled ? 'No new games to check.' : checked ? `Checked ${plural(checked, 'game')} and found ${plural(found, 'mistake')}.` : '';
  } catch (error) { errors.push(error.message); }
  finally { stopEngine(); lock?.release?.(); job = null; message = [message, ...errors].filter(Boolean).join(' '); renderGames(train); }
}
