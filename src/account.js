import { createAuthClient } from '@neondatabase/auth';
import { setAccount, getAccount, sync, pendingCount, guestAttempts, importGuest, onChange, storageFull } from './store.js';
import { $ } from './util.js';

const auth = createAuthClient(`${location.origin}/api/auth`);
let mode = 'signin', resetToken = null;

function setMode(next) {
  mode = next;
  $('authMessage').textContent = '';
  $('authTitle').textContent = getAccount() ? 'Account' : { signin: 'Sign in', signup: 'Create account', forgot: 'Reset password', reset: 'Choose a new password' }[mode];
  $('authSubmit').textContent = { signin: 'Sign in', signup: 'Create account', forgot: 'Send reset link', reset: 'Save password' }[mode];
  $('nameField').classList.toggle('hidden', mode !== 'signup'); $('accountName').required = mode === 'signup';
  $('emailField').classList.toggle('hidden', mode === 'reset'); $('accountEmailInput').required = mode !== 'reset';
  $('passwordField').classList.toggle('hidden', mode === 'forgot'); $('accountPassword').required = mode !== 'forgot';
  $('accountPassword').autocomplete = mode === 'signin' ? 'current-password' : 'new-password';
  $('accountPassword').minLength = mode === 'signin' ? 1 : 8;
  $('authTabs').classList.toggle('hidden', !['signin', 'signup'].includes(mode));
  for (const b of $('authTabs').children) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  $('forgotPassword').classList.toggle('hidden', !['signin', 'reset'].includes(mode));
  $('backToSignIn').classList.toggle('hidden', !['forgot', 'reset'].includes(mode));
}
function render() {
  const user = getAccount();
  $('accountBtn').textContent = user ? 'Account' : 'Sign in';
  $('accountEmail').textContent = user?.email || '';
  $('signedIn').classList.toggle('hidden', !user); $('signedOut').classList.toggle('hidden', !!user);
  $('importGuest').classList.toggle('hidden', !user || !guestAttempts());
}
export async function refreshAccount() {
  try {
    const { data, error } = await auth.getSession({ query: { disableCookieCache: true } });
    if (error) throw error;
    await setAccount(data?.user || null);
  } catch { $('syncStatus').textContent = navigator.onLine ? 'Saved on this device' : 'Offline, saved here'; }
  render();
}
export function initAccount() {
  window.addEventListener('online', () => { if (!getAccount()) refreshAccount(); });
  onChange(why => {
    if (why === 'account') { render(); $('syncStatus').textContent = getAccount() ? '' : 'Saved on this device'; }
    if (storageFull) $('syncStatus').textContent = 'Device storage is full';
    else if (why === 'syncing') $('syncStatus').textContent = 'Saving…';
    else if (why === 'synced' || why === 'remote') $('syncStatus').textContent = pendingCount() ? '' : 'Saved';
    else if (why === 'offline') $('syncStatus').textContent = 'Offline, saved here';
  });
  $('accountBtn').addEventListener('click', () => { setMode('signin'); render(); $('accountDialog').showModal(); });
  $('closeAccount').addEventListener('click', () => $('accountDialog').close());
  for (const b of $('authTabs').children) b.addEventListener('click', () => setMode(b.dataset.mode));
  $('forgotPassword').addEventListener('click', () => setMode('forgot'));
  $('backToSignIn').addEventListener('click', () => setMode('signin'));
  $('importGuest').addEventListener('click', () => { importGuest(); render(); $('accountMessage').textContent = 'Added to your account.'; });
  $('signOut').addEventListener('click', async () => {
    $('signOut').disabled = true; $('accountMessage').textContent = '';
    try {
      await sync();
      const { error } = await auth.signOut();
      if (error) throw error;
      await setAccount(null); $('accountDialog').close();
    } catch { $('accountMessage').textContent = 'Could not sign out. Your progress is safe here; try again when connected.'; }
    finally { $('signOut').disabled = false; render(); }
  });
  $('authForm').addEventListener('submit', async e => {
    e.preventDefault();
    const badLink = 'This reset link is invalid or has expired. Use Forgot password to get a new one.';
    if (mode === 'reset' && !resetToken) { $('authMessage').textContent = badLink; return; }
    const submitted = mode, email = $('accountEmailInput').value.trim(), password = $('accountPassword').value;
    $('authSubmit').disabled = true; $('authMessage').textContent = '';
    try {
      const { error } = await (submitted === 'signup' ? auth.signUp.email({ email, password, name: $('accountName').value.trim(), callbackURL: location.origin })
        : submitted === 'signin' ? auth.signIn.email({ email, password })
        : submitted === 'forgot' ? auth.requestPasswordReset({ email, redirectTo: `${location.origin}/?reset=1` })
        : auth.resetPassword({ newPassword: password, token: resetToken }));
      if (error) throw new Error(error.message || 'Please try again.');
      $('accountPassword').value = '';
      if (submitted === 'forgot') { $('authMessage').textContent = 'Check your email for a reset link.'; return; }
      if (submitted === 'reset') { resetToken = null; setMode('signin'); $('authMessage').textContent = 'Password saved. Sign in to continue.'; return; }
      await refreshAccount();
      if (!getAccount()) $('authMessage').textContent = 'Check your email to verify your account, then sign in.';
      else if (guestAttempts()) setMode('signin'); // stay open to offer the earlier progress
      else $('accountDialog').close();
    } catch (error) { $('authMessage').textContent = submitted === 'reset' ? badLink : error.message || 'Unable to connect.'; }
    finally { $('authSubmit').disabled = false; }
  });
  setMode('signin'); render();
  // The emailed link lands on ?reset=1&token=...; take the token out of the URL at once.
  const params = new URLSearchParams(location.search);
  if (params.has('reset')) {
    resetToken = params.has('error') ? null : params.get('token');
    history.replaceState(null, '', location.pathname);
    setMode('reset'); $('accountDialog').showModal();
  }
}
