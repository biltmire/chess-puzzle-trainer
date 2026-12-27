// All of a player's data: cached on the device first, uploaded when possible.
const GUEST = 'chess:guest';
const LAST = 'chess:lastAccount';
const accountKey = id => `chess:account:${id}`;
const blank = () => ({ items: {}, dirty: [], cursor: 0, current: null, themeQueue: [] });

function read(key) {
  try { return { ...blank(), ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch { return blank(); }
}
const last = localStorage.getItem(LAST);
let key = last ? accountKey(last) : GUEST;
let data = read(key);
let account = null;
let timer = null, running = null;
const listeners = new Set();

export const local = {
  get current() { return data.current; }, set current(v) { data.current = v; persist(); },
  get themeQueue() { return data.themeQueue; }, set themeQueue(v) { data.themeQueue = v; persist(); },
};
export const getAccount = () => account;
export const onChange = fn => listeners.add(fn);
const emit = why => listeners.forEach(fn => fn(why));
export let storageFull = false;
function persist() {
  try { localStorage.setItem(key, JSON.stringify(data)); storageFull = false; } catch { storageFull = true; }
}

export const all = kind => Object.values(data.items[kind] || {});
export const get = (kind, id) => data.items[kind]?.[id];
export function put(kind, id, value) { putMany([{ kind, id, data: value }]); }
export function putMany(items) {
  for (const i of items) {
    (data.items[i.kind] ||= {})[i.id] = i.data;
    const ref = `${i.kind}|${i.id}`;
    if (!data.dirty.includes(ref)) data.dirty.push(ref);
  }
  persist(); emit('local'); schedule();
}
const DEFAULTS = { startRating: null, setSize: 100, setPerDay: 10, sound: true, includeBullet: false, lichess: '', chesscom: '' };
export const settings = () => ({ ...DEFAULTS, ...get('settings', 'main') });
export function saveSettings(patch) { put('settings', 'main', { ...settings(), ...patch, updatedAt: Date.now() }); }

function schedule() { clearTimeout(timer); if (account) timer = setTimeout(() => sync().catch(() => {}), 800); }

export function sync() {
  if (!account) return Promise.resolve();
  running ||= run().finally(() => { running = null; });
  return running;
}
async function run() {
  const owner = account, target = data;
  emit('syncing');
  let received = false;
  try {
    for (let more = true; more;) {
      const batch = [];
      let size = 0;
      for (const ref of target.dirty) {
        const cut = ref.indexOf('|'), kind = ref.slice(0, cut), id = ref.slice(cut + 1);
        const item = { kind, id, data: target.items[kind][id] };
        size += JSON.stringify(item).length;
        if (batch.length && (batch.length >= 400 || size > 2_000_000)) break;
        batch.push({ ref, item });
      }
      const res = await fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Account-Id': owner.id },
        body: JSON.stringify({ cursor: target.cursor, items: batch.map(b => b.item) }), signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Sync failed.');
      const reply = await res.json();
      if (data !== target) return; // the account changed while we waited
      // Anything edited again during the request stays queued.
      const sent = new Set(batch.filter(b => target.items[b.item.kind][b.item.id] === b.item.data).map(b => b.ref));
      target.dirty = target.dirty.filter(ref => !sent.has(ref));
      for (const i of reply.items) {
        if (target.dirty.includes(`${i.kind}|${i.id}`)) continue;
        const known = target.items[i.kind]?.[i.id];
        (target.items[i.kind] ||= {})[i.id] = i.data;
        if (!known) received = true;
      }
      target.cursor = reply.cursor;
      persist();
      more = reply.more || target.dirty.length > 0;
    }
    emit(received ? 'remote' : 'synced');
  } catch (error) { emit('offline'); throw error; }
}

export async function setAccount(user) {
  if (user?.id === account?.id && !!user === !!account) return sync().catch(() => {});
  account = user;
  if (user) localStorage.setItem(LAST, user.id); else localStorage.removeItem(LAST);
  key = user ? accountKey(user.id) : GUEST;
  data = read(key);
  emit('account');
  if (user) await sync().catch(() => {});
}
export const pendingCount = () => data.dirty.length;

// Guest work pools into the account: attempts are facts, so nothing is replaced.
export function guestAttempts() { return account ? Object.keys(read(GUEST).items.attempt || {}).length : 0; }
export function importGuest() {
  const guest = read(GUEST), items = [];
  for (const [kind, rows] of Object.entries(guest.items)) {
    if (kind === 'settings' && get('settings', 'main')) continue;
    for (const [id, value] of Object.entries(rows)) items.push({ kind, id, data: value });
  }
  putMany(items);
  localStorage.removeItem(GUEST);
}

window.addEventListener('online', () => sync().catch(() => {}));
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync().catch(() => {}); });
window.addEventListener('storage', e => { if (e.key === key && e.newValue) { data = read(key); emit('remote'); } });
