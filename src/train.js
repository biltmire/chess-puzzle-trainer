import { Chessground } from 'chessground';
import { local, put } from './store.js';
import { model, pick, fillThemeQueue } from './model.js';
import { positionAt, playerColor, legalDests, needsPromotion, tryMove, parseUci, solutionSan } from '../lib/solver.js';
import { THEMES } from '../lib/picks.js';
import { REVIEW_DAYS } from '../lib/derive.js';
import { $, esc, uid, duration, plural } from './util.js';
import { cues, reactTo } from './sound.js';

let ground = null, session = null, mode = 'auto', token = 0, onDone = () => {};
let shownAt = null; // running clock; null while hidden, answered or animating
const side = c => c === 'w' ? 'white' : 'black';
const wait = ms => new Promise(r => setTimeout(r, ms));

export function initTrain(done) {
  onDone = done;
  $('hintBtn').addEventListener('click', hint);
  $('solutionBtn').addEventListener('click', showSolution);
  $('nextBtn').addEventListener('click', next);
  document.addEventListener('visibilitychange', () => { document.hidden ? pauseClock() : resumeClock(); });
  window.addEventListener('pagehide', pauseClock);
}
function pauseClock() {
  if (shownAt === null || !session) return;
  session.ms += performance.now() - shownAt; shownAt = null; keep();
}
function resumeClock() {
  if (session && !session.recorded && !session.finished && session.ready && !$('trainView').classList.contains('hidden')) shownAt ??= performance.now();
}
function keep() {
  if (!session || session.finished) { local.current = null; return; }
  const { item, index, ms, recorded, attemptId } = session;
  local.current = { item, index, ms, recorded, attemptId, mode };
}
export function leaveTrain() { pauseClock(); token++; if (session) session.ready = false; }

export function startTrain(wanted) {
  // Resume an unfinished puzzle only when it belongs to what was asked for.
  const saved = local.current;
  const fits = saved && (wanted === 'auto' || wanted === saved.item.source);
  mode = wanted;
  if (fits) load(saved.item, saved); else next();
}
async function next() {
  const mine = ++token;
  session = null; local.current = null;
  let item = pick(model(), mode);
  if (!item && (mode === 'theme' || mode === 'auto')) {
    $('result').className = 'result'; $('result').textContent = 'Finding puzzles…';
    try { await fillThemeQueue(); } catch (error) { if (mine === token) onDone(error.message); return; }
    if (mine !== token) return;
    item = pick(model(), mode);
  } else fillThemeQueue().catch(() => {});
  if (!item) return onDone(mode === 'review' ? 'No mistakes are due. Nice.' : mode === 'set' ? 'This set is finished.' : 'No puzzles found.');
  load(item);
}

async function load(item, saved = null) {
  const mine = ++token, { puzzle } = item;
  session = { item, index: saved?.index || 1, ms: saved?.ms || 0, recorded: !!saved?.recorded, attemptId: saved?.attemptId, ready: false, finished: false, hints: 0 };
  shownAt = null; keep(); header();
  $('hintBtn').classList.remove('hidden'); $('solutionBtn').classList.remove('hidden'); $('nextBtn').classList.toggle('hidden', !session.recorded);
  $('promotion').classList.add('hidden');
  say('', session.recorded ? 'Keep looking' : '', session.recorded ? 'This one already counts as a miss.' : '');
  const before = positionAt(puzzle, session.index - 1);
  const config = { fen: before.fen(), orientation: side(playerColor(puzzle)), turnColor: side(before.turn()), check: false, lastMove: undefined,
    coordinates: true, highlight: { lastMove: true, check: true }, animation: { enabled: true, duration: 220 },
    movable: { free: false, color: undefined, dests: new Map(), showDests: true, events: { after: played } },
    premovable: { enabled: false }, drawable: { enabled: false }, draggable: { showGhost: true } };
  if (ground) { ground.setAutoShapes([]); ground.set({ ...config, highlight: { ...config.highlight, custom: new Map() } }); } else ground = Chessground($('board'), config);
  ground.redrawAll();
  await wait(450);
  if (mine !== token) return;
  show(session.index, puzzle.moves[session.index - 1]); cues.move();
  playerTurn();
}
// Puts the position after `index` moves on the board.
function show(index, lastUci, marks) {
  const chess = positionAt(session.item.puzzle, index);
  const m = lastUci && parseUci(lastUci);
  ground.set({ fen: chess.fen(), turnColor: side(chess.turn()), check: chess.inCheck(), lastMove: m ? [m.from, m.to] : undefined,
    movable: { color: undefined, dests: new Map() }, highlight: { custom: marks || new Map() } });
  return chess;
}
function playerTurn() {
  const chess = positionAt(session.item.puzzle, session.index);
  ground.set({ turnColor: side(chess.turn()), movable: { color: side(chess.turn()), dests: legalDests(chess) } });
  session.ready = true;
  if (!document.hidden) resumeClock();
}
async function played(from, to) {
  if (!session?.ready) return;
  const chess = positionAt(session.item.puzzle, session.index);
  let uci = from + to;
  if (needsPromotion(chess, from, to)) {
    const mine = token, piece = await choosePromotion();
    if (mine !== token) return;
    if (!piece) { show(session.index, session.item.puzzle.moves[session.index - 1]); return playerTurn(); }
    uci += piece;
  }
  answer(uci);
}
function choosePromotion() {
  const box = $('promotion');
  box.innerHTML = [['q', 'Queen'], ['n', 'Knight'], ['r', 'Rook'], ['b', 'Bishop']].map(([k, n]) => `<button data-piece="${k}">${n}</button>`).join('');
  box.classList.remove('hidden');
  return new Promise(resolve => { box.onclick = e => { box.classList.add('hidden'); resolve(e.target.dataset.piece || null); }; });
}
async function answer(uci) {
  const { puzzle } = session.item, mine = token, index = session.index;
  const verdict = tryMove(puzzle, index, uci);
  if (!verdict.legal) { show(index, puzzle.moves[index - 1]); return playerTurn(); }
  session.ready = false;
  const { to } = parseUci(uci);
  if (!verdict.correct) {
    record(false);
    ground.set({ movable: { color: undefined, dests: new Map() }, highlight: { custom: new Map([[to, 'wrong']]) } });
    say('bad', `${verdict.san} isn't it`, 'Try again, or see the solution.');
    $('nextBtn').classList.remove('hidden');
    await wait(700);
    if (mine !== token) return;
    show(index, puzzle.moves[index - 1]);
    return playerTurn();
  }
  if (verdict.done) {
    const clean = !session.recorded;
    if (clean) record(true);
    // An alternative mate isn't in the stored line, so draw the board from the move itself.
    const chess = positionAt(puzzle, index); chess.move(parseUci(uci));
    ground.set({ fen: chess.fen(), check: chess.inCheck(), lastMove: [parseUci(uci).from, to], movable: { color: undefined, dests: new Map() }, highlight: { custom: new Map([[to, 'right']]) } });
    return finish(clean);
  }
  show(index + 1, uci, new Map([[to, 'right']])); cues.move();
  await wait(420);
  if (mine !== token) return;
  session.index = verdict.nextIndex; keep();
  show(session.index, puzzle.moves[session.index - 1]); cues.move();
  playerTurn();
}
// Exactly one result per puzzle shown: the first miss, hint or solve decides it.
function record(correct) {
  if (session.recorded) return;
  pauseClock();
  const { item } = session, { puzzle } = item, before = model().rating.rating;
  session.recorded = true; session.attemptId = uid();
  put('attempt', session.attemptId, { id: session.attemptId, puzzleId: puzzle.id, ts: Date.now(), correct, ms: Math.round(session.ms), source: item.source,
    ...(puzzle.rating ? { rating: puzzle.rating } : {}), themes: puzzle.themes,
    ...(item.setId ? { setId: item.setId, cycle: item.cycle } : {}), ...(item.isNew ? { isNew: true } : {}), ...(correct ? {} : { puzzle: { ...puzzle } }) });
  keep();
  const m = model();
  session.delta = m.rating.rating - before;
  reactTo(correct, m.streak); header();
}
function hint() {
  if (!session?.ready) return;
  const m = parseUci(session.item.puzzle.moves[session.index]);
  record(false); session.hints++;
  $('nextBtn').classList.remove('hidden');
  if (session.hints === 1) { ground.set({ highlight: { custom: new Map([[m.from, 'hint']]) } }); say('', 'Move the marked piece', 'A hint counts as a miss, so this puzzle will come back.'); }
  else ground.set({ highlight: { custom: new Map([[m.from, 'hint'], [m.to, 'hint']]) } });
}
async function showSolution() {
  if (!session?.ready) return;
  const mine = ++token, { puzzle } = session.item;
  record(false); session.ready = false;
  $('hintBtn').classList.add('hidden'); $('solutionBtn').classList.add('hidden'); $('nextBtn').classList.remove('hidden');
  for (let i = session.index; i < puzzle.moves.length; i++) {
    show(i + 1, puzzle.moves[i]); cues.move();
    await wait(750);
    if (mine !== token) return;
  }
  finish(false, true);
}
function finish(clean, shown = false) {
  const { item } = session, { puzzle } = item, m = model();
  session.finished = true; keep();
  $('hintBtn').classList.add('hidden'); $('solutionBtn').classList.add('hidden'); $('nextBtn').classList.remove('hidden');
  const parts = [];
  if (session.delta) parts.push(`Rating ${session.delta > 0 ? '+' : ''}${session.delta}`);
  if (clean) parts.push(duration(session.ms));
  const r = m.reviews.get(puzzle.id);
  if (r) parts.push(`back in ${plural(REVIEW_DAYS[r.stage], 'day')}`);
  const themes = puzzle.themes.filter(t => THEMES[t]).map(t => THEMES[t]);
  say(clean ? 'good' : 'bad', clean ? 'Solved' : shown ? 'Solution' : 'Solved after a miss', `${parts.join(' · ')}<br>${esc(solutionSan(puzzle))}${themes.length ? `<br>${esc(themes.join(', '))}` : ''}${
    puzzle.url ? `<br>You played ${esc(puzzle.played)}. <a href="${esc(puzzle.url)}" target="_blank" rel="noopener">See the game</a> <button class="quiet small" id="dismissBtn">Not a good puzzle</button>` : ''}`, true);
  $('dismissBtn')?.addEventListener('click', () => { put('dismiss', puzzle.id, { puzzleId: puzzle.id }); next(); });
  $('nextBtn').focus({ preventScroll: true });
}
function say(kind, title, detail = '', html = false) {
  $('result').className = `result ${kind}`;
  $('result').innerHTML = title ? `<strong>${esc(title)}</strong><p class="muted small">${html ? detail : esc(detail)}</p>` : '';
}
function header() {
  const { item } = session, m = model(), st = m.setState;
  $('trainSource').textContent = item.source === 'set' ? `Woodpecker, cycle ${item.cycle}: ${st.cycles[item.cycle - 1]?.done ?? 0} of ${st.set.puzzles.length}`
    : item.source === 'review' ? (item.puzzle.url ? `Your game against ${item.puzzle.opponent}` : 'A puzzle you missed')
    : item.puzzle.drill ? `Weak spot: ${THEMES[item.puzzle.drill]}` : 'Puzzles at your level';
  $('trainTask').textContent = `${playerColor(item.puzzle) === 'w' ? 'White' : 'Black'} to move`;
  $('trainRating').textContent = m.rating.rating;
  $('trainCombo').textContent = m.streak >= 2 ? `${m.streak} in a row` : '';
  $('setMeter').firstElementChild.style.width = item.source === 'set' ? `${(st.cycles[item.cycle - 1]?.done || 0) / st.set.puzzles.length * 100}%` : '0';
}
