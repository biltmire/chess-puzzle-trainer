// Validation shared by the sync API and the local dev server.
export const KINDS = new Set(['attempt', 'set', 'mistake', 'game', 'dismiss', 'settings']);
export const MAX_ITEMS = 500;
export const MAX_ITEM_BYTES = 100000;

export function validItems(items) {
  return Array.isArray(items) && items.length <= MAX_ITEMS && items.every(i =>
    i && KINDS.has(i.kind) && typeof i.id === 'string' && i.id.length > 0 && i.id.length <= 100
    && i.data && typeof i.data === 'object' && !Array.isArray(i.data) && JSON.stringify(i.data).length <= MAX_ITEM_BYTES);
}

export function puzzleQuery(body) {
  const rating = Math.round(Number(body?.rating)), count = Math.round(Number(body?.count));
  if (!Number.isFinite(rating) || !Number.isFinite(count) || count < 1) return null;
  const exclude = Array.isArray(body.exclude) ? body.exclude.filter(x => typeof x === 'string' && x.length <= 12).slice(0, 5000) : [];
  const theme = typeof body.theme === 'string' && /^[A-Za-z0-9]{1,30}$/.test(body.theme) ? body.theme : null;
  return { rating: Math.min(2800, Math.max(600, rating)), count: Math.min(300, count), theme, exclude };
}
