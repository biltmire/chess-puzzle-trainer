export function authUrl(path) {
  const base = process.env.NEON_AUTH_BASE_URL;
  if (!base) throw new Error('Account authentication is not configured.');
  return `${base.replace(/\/$/, '')}/${path}`;
}

export function sameOrigin(req) {
  return req.headers.origin === process.env.APP_ORIGIN;
}

export async function getUser(req) {
  if (!req.headers.cookie) return null;
  const response = await fetch(authUrl('get-session?disableCookieCache=true'), {
    headers: { Cookie: req.headers.cookie, Origin: process.env.APP_ORIGIN },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Account service unavailable.');
  const session = await response.json();
  return session?.session && session?.user ? session.user : null;
}
