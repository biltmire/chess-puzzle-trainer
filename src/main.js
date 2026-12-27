import { local, settings, saveSettings, onChange } from './store.js';
import { model, createSet, fillThemeQueue } from './model.js';
import { initTrain, startTrain, leaveTrain } from './train.js';
import { initAccount, refreshAccount } from './account.js';
import { renderGames } from './games.js';
import { renderProgress } from './progress.js';
import { REVIEW_DAYS, dayKey } from '../lib/derive.js';
import { $, esc, duration, plural } from './util.js';

let view = 'home', notice = '', busy = false;

function go(next, message = '') {
  if (view === 'train' && next !== 'train') leaveTrain();
  view = next; notice = message;
  for (const name of ['home', 'train', 'games', 'progress', 'settings']) $(`${name}View`).classList.toggle('hidden', name !== view);
  for (const b of document.querySelectorAll('.tabs button')) b.dataset.view === (view === 'train' ? 'home' : view) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  scrollTo(0, 0); render();
}
const train = mode => { go('train'); startTrain(mode); };
function render() {
  if (view === 'home') renderHome();
  if (view === 'games') renderGames(train);
  if (view === 'progress') renderProgress();
  if (view === 'settings') renderSettings();
}

function renderHome() {
  const host = $('homeView'), s = settings();
  if (host.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  if (!s.startRating) {
    host.innerHTML = `<h1 class="big">Puzzles that stick</h1><p class="muted">You'll repeat one set of puzzles, faster each time, and anything you miss comes back until you know it.</p>
      <form id="welcome" class="panel"><label>Your puzzle rating, roughly<input id="startRating" type="number" inputmode="numeric" min="600" max="2800" value="1200" required /></label>
      <label>Puzzles in your set<input id="startSize" type="number" inputmode="numeric" min="20" max="300" value="${s.setSize}" required /></label>
      <p class="muted small">On chess.com, look under Puzzles. A guess is fine; it adjusts quickly.</p>
      <button class="primary go">Build my first set</button><p role="status">${esc(notice)}</p></form>`;
    $('welcome').addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      const startRating = Number($('startRating').value), setSize = Number($('startSize').value), button = e.target.querySelector('button');
      busy = true; button.disabled = true; button.textContent = 'Building…'; document.activeElement?.blur();
      // The rating is saved only once the set exists, so a failure leaves this screen in place.
      try { await createSetAt(startRating, setSize); notice = ''; } catch (error) { notice = error.message; }
      busy = false; render();
    });
    return;
  }
  const m = model(), st = m.setState, l = m.level, c = st?.current, i = l.level - 1, from = Math.max(0, i - 2);
  const setToday = m.attempts.filter(a => a.source === 'set' && dayKey(a.ts) === dayKey(Date.now())).length;
  const dueToday = m.due.today.length, moreDue = m.due.allDue - dueToday;
  host.innerHTML = `
    <div class="panel"><div class="row"><div><p class="muted small">Puzzle rating</p><p class="big">${m.rating.rating}</p></div><div style="text-align:right"><p class="muted small">Day streak</p><p class="big">${m.days}</p></div></div>
      <div class="path">${[0, 1, 2, 3, 4].map(k => from + k).map(n => `<div class="${n < i ? 'past' : n === i ? 'now' : ''}"><i>${n + 1}</i>${l.nameAt(n)}</div>`).join('')}</div>
      <div class="meter"><div style="width:${l.progress * 100}%"></div></div><p class="muted small">Best ${m.rating.peak}. ${l.next} at ${l.floor + 100}.</p></div>
    ${notice ? `<p role="status">${esc(notice)}</p>` : ''}
    <button class="primary go" data-mode="auto">${local.current ? 'Resume puzzle' : 'Train'}</button>
    <button class="mode" data-mode="review" ${m.due.allDue ? '' : 'disabled'}><strong>My mistakes</strong><span class="count">${dueToday}</span><span class="muted small">${m.due.allDue ? `Due today${moreDue > 0 ? `, ${moreDue} more waiting` : ''}` : m.reviews.size ? 'Nothing due right now' : 'Misses return after 1, 3, 7, 16 and 35 days'}</span></button>
    ${st && !st.finished ? `<button class="mode" data-mode="set"><strong>Woodpecker set, cycle ${c.cycle} of 7</strong><span class="count">${c.done}/${c.total}</span><span class="muted small">${setToday} of ${m.settings.setPerDay} today. ${duration(c.ms)} so far${c.targetMs ? `, target ${duration(c.targetMs)}` : ''}</span></button>` : ''}
    <button class="mode" data-mode="theme"><strong>Weak spots</strong><span class="count"></span><span class="muted small">${m.weak.length ? esc(m.weak.map(w => w.label).join(', ')) : 'Mixed puzzles until your weak themes show up'}</span></button>
    <button class="${st && !st.finished ? 'quiet' : 'secondary'}" id="newSet">${st?.finished ? 'All 7 cycles done. Start a new set' : 'Start a new set'}</button>`;
  host.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => train(b.dataset.mode)));
  $('newSet').addEventListener('click', async e => {
    if (busy || (st && !st.finished && !confirm('Replace your current set? Its results stay in your progress, but its remaining cycles stop.'))) return;
    busy = true; e.target.disabled = true;
    try { await createSet(m.settings.setSize); if (local.current?.item.source === 'set') local.current = null; notice = 'New set ready.'; } catch (error) { notice = error.message; }
    busy = false; render();
  });
}
async function createSetAt(startRating, setSize) {
  await createSet(setSize, startRating);
  saveSettings({ startRating, setSize });
  fillThemeQueue().catch(() => {});
}
function renderSettings() {
  if ($('settingsView').contains(document.activeElement) && document.activeElement.type === 'number') return;
  const s = settings();
  $('settingsView').innerHTML = `<h1 class="big">Settings</h1><form id="settingsForm" class="panel">
    <label>Woodpecker puzzles per day<input name="setPerDay" type="number" inputmode="numeric" min="1" max="300" value="${s.setPerDay}" required /></label>
    <p class="muted small">After these, Train moves on to your weak spots. Open the set directly to do more.</p>
    <label>Puzzles in your next set<input name="setSize" type="number" inputmode="numeric" min="20" max="300" value="${s.setSize}" required /></label>
    <label class="check"><input name="sound" type="checkbox" ${s.sound ? 'checked' : ''} />Sounds</label>
    <button class="primary">Save</button><p role="status">${esc(notice)}</p></form>
    <div class="panel small muted"><p>Missed puzzles return after ${REVIEW_DAYS.join(', ')} days. Puzzles come from the <a href="https://database.lichess.org/" target="_blank" rel="noopener">Lichess database</a> (CC0). Uses chessground and Stockfish.</p>
    <p>This app is free software under the GPL. <a href="https://github.com/biltmire/chess-puzzle-trainer" target="_blank" rel="noopener">Source code</a></p></div>`;
  $('settingsForm').addEventListener('submit', e => {
    e.preventDefault(); const f = e.target.elements;
    document.activeElement?.blur(); notice = 'Saved.';
    saveSettings({ setPerDay: Number(f.setPerDay.value), setSize: Number(f.setSize.value), sound: f.sound.checked });
  });
}

document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.view)));
$('homeBtn').addEventListener('click', () => go('home'));
initTrain(message => go('home', message));
initAccount();
// Training redraws itself; other screens follow the data.
onChange(why => { if (why === 'account' && view === 'train') go('home'); else if (view !== 'train' && ['local', 'remote', 'account'].includes(why)) render(); });
go('home');
refreshAccount().then(() => { if (settings().startRating) fillThemeQueue().catch(() => {}); });
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('/sw.js').catch(() => {});
