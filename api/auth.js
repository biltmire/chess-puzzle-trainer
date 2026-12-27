import { authUrl, sameOrigin } from '../lib/auth.js';

const endpoints = new Set([
  'get-session', 'sign-up/email', 'sign-in/email', 'sign-out',
  'request-password-reset', 'reset-password', 'send-verification-email',
  'verify-email', 'reset-password/verify',
]);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const url = new URL(req.url, 'http://localhost');
  const path = url.searchParams.get('authPath') || url.pathname.replace(/^\/api\/auth\//, '');
  url.searchParams.delete('authPath');
  if (!endpoints.has(path) && !/^reset-password\/[A-Za-z0-9_-]+$/.test(path)) {
    return res.status(404).json({ error: 'Not found.' });
  }
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).end();
  if (req.method === 'POST' && !sameOrigin(req)) {
    return res.status(403).json({ error: 'Invalid request origin.' });
  }
  try {
    const headers = { 'Content-Type': 'application/json', Origin: process.env.APP_ORIGIN };
    if (req.headers.cookie) headers.Cookie = req.headers.cookie;
    const upstream = await fetch(authUrl(path) + url.search, {
      method: req.method, headers,
      body: req.method === 'POST' ? JSON.stringify(req.body || {}) : undefined,
      redirect: 'manual', signal: AbortSignal.timeout(15000),
    });
    const cookies = upstream.headers.getSetCookie().map(cookie =>
      cookie.replace(/;\s*Domain=[^;]*/gi, '').replace(/;\s*SameSite=None/gi, '; SameSite=Lax')
    );
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    const location = upstream.headers.get('location');
    if (location) res.setHeader('Location', location);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    return res.status(upstream.status).send(await upstream.text());
  } catch {
    return res.status(503).json({ message: 'Account service unavailable. Please try again.' });
  }
}
