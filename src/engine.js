// Stockfish in a worker, one search at a time.
let worker = null, handler = null;
const send = text => worker.postMessage(text);

function start() {
  if (worker) return Promise.resolve();
  return new Promise((resolve, reject) => {
    worker = new Worker('/engine/stockfish-19-lite-single.js');
    const timer = setTimeout(() => { stopEngine(); reject(new Error('The chess engine took too long to load.')); }, 60000);
    worker.onerror = () => { clearTimeout(timer); stopEngine(); reject(new Error('The chess engine could not start.')); };
    worker.onmessage = e => {
      const line = String(e.data);
      if (line === 'uciok') { send('setoption name Hash value 32'); send('isready'); }
      else if (line === 'readyok' && !handler) { clearTimeout(timer); resolve(); }
      else handler?.(line);
    };
    send('uci');
  });
}
export function stopEngine() { worker?.terminate(); worker = null; handler = null; }

export async function analyse(fen, { multipv = 1, depth = 12 } = {}) {
  await start();
  return new Promise((resolve, reject) => {
    const lines = [];
    const timer = setTimeout(() => { stopEngine(); reject(new Error('The chess engine stopped responding.')); }, 60000);
    handler = line => {
      const m = /^info .*? multipv (\d+) .*?score (cp|mate) (-?\d+)(.*?) pv (.+)$/.exec(line);
      if (m && !/bound/.test(m[4])) lines[m[1] - 1] = { [m[2]]: Number(m[3]), pv: m[5].trim().split(/\s+/) };
      if (line.startsWith('bestmove')) { clearTimeout(timer); handler = null; resolve(lines.filter(Boolean)); }
    };
    send(`setoption name MultiPV value ${multipv}`);
    send(`position fen ${fen}`);
    send(`go depth ${depth} movetime 4000`);
  });
}
