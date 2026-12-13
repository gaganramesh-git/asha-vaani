// Login and background sync for the register page. The register keeps working with no account and no server:
// this only switches on when the server says accounts exist. Saving never waits for the network.
import { accountsAvailable, emptyMeta, syncOnce, pendingCount } from './sync.js';

const USER_STORE = 'asha-vaani-user';
const metaKey = user => `asha-vaani-sync:u:${user.id}`;
export const registerKey = user => `asha-vaani-v2:u:${user.id}`;
const SYNC_EVERY = 60_000;
const AFTER_SAVE = 1_500;

function readJson(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
function writeJson(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* still works for this visit */ } }
function forget(key) { try { localStorage.removeItem(key); } catch { /* nothing to remove */ } }

// The ASHA this phone last logged in as. Kept so she can go on working with no signal.
export const cachedUser = () => {
  const u = readJson(USER_STORE);
  return u && Number.isInteger(u.id) && u.role === 'asha' ? u : null;
};

async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try { json = await res.json(); } catch { /* empty body */ }
  return { status: res.status, json };
}

export function createAccount({ $, T, getState, setState, onUserChange }) {
  let user = cachedUser();
  let meta = user ? readJson(metaKey(user)) ?? emptyMeta() : emptyMeta();
  let enabled = false;
  let syncing = false;
  let again = false;
  let timer = null;
  let status = { kind: 'idle', at: null };

  const time = ms => new Date(ms).toLocaleTimeString(T('hi-IN', 'en-IN'), { hour: 'numeric', minute: '2-digit' });

  function render() {
    $('account-box').hidden = !enabled;
    document.body.classList.toggle('signed-in', Boolean(user));
    $('account-label').textContent = user ? user.name : T('लॉग इन', 'Log in');
    const waiting = user ? pendingCount(getState(), meta) : 0;
    const text = !user ? T('सिर्फ़ इस फ़ोन पर', 'This phone only')
      : status.kind === 'syncing' ? T('सिंक हो रहा है…', 'Syncing…')
      : status.kind === 'logged-out' ? T('दोबारा लॉग इन करें', 'Log in again to sync')
      : waiting ? T(`${waiting} भेजना बाकी${status.kind === 'offline' ? ' · नेटवर्क नहीं' : ''}`, `${waiting} waiting to send${status.kind === 'offline' ? ' · no signal' : ''}`)
      : status.at ? T(`सिंक ${time(status.at)}`, `Synced ${time(status.at)}`) : T('सिंक बाकी', 'Not synced yet');
    $('sync-status').textContent = text;
    $('sync-status').classList.toggle('waiting', Boolean(user && (waiting || status.kind === 'logged-out')));
    // An expired session: she keeps working, and the login form is offered again.
    $('signed-out').hidden = Boolean(user) && status.kind !== 'logged-out';
    $('signed-in').hidden = !user;
    if (user) {
      $('account-name').textContent = `${user.name} (${user.username})`;
      $('sync-detail').textContent = text;
    }
  }

  async function syncNow() {
    if (!enabled || !user) return;
    if (syncing) { again = true; return; }
    syncing = true;
    status = { ...status, kind: 'syncing' };
    render();
    const who = user;
    try {
      let result;
      do {
        result = await syncOnce({
          getState, setState, meta, now: () => Date.now(),
          request: (path, body) => api('POST', path, body),
        });
        if (user !== who) return; // logged out while the request travelled
        meta = result.meta;
        writeJson(metaKey(who), meta);
      } while (result.ok && result.more);
      status = result.ok ? { kind: 'idle', at: Date.now() } : { kind: result.error === 'logged-out' ? 'logged-out' : 'offline', at: status.at };
    } finally {
      syncing = false;
      render();
      if (again) { again = false; schedule(AFTER_SAVE); }
    }
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(syncNow, ms);
  }

  function switchUser(next) {
    user = next;
    meta = user ? readJson(metaKey(user)) ?? emptyMeta() : emptyMeta();
    status = { kind: 'idle', at: null };
    if (user) writeJson(USER_STORE, user); else forget(USER_STORE);
    onUserChange(user);
    render();
  }

  async function login(event) {
    event.preventDefault();
    const username = $('login-username').value.trim();
    const password = $('login-password').value;
    $('login-error').textContent = '';
    let res;
    try { res = await api('POST', '/api/login', { username, password }); }
    catch { $('login-error').textContent = T('नेटवर्क नहीं है। बाद में कोशिश करें।', 'No network. Try again later.'); return; }
    if (res.status !== 200) {
      $('login-error').textContent = res.status === 429 ? T('बहुत बार गलत पासवर्ड। 15 मिनट बाद कोशिश करें।', 'Too many wrong passwords. Try again in 15 minutes.')
        : T('नाम या पासवर्ड गलत है।', 'Wrong username or password.');
      return;
    }
    $('login-password').value = '';
    if (res.json.user.role === 'anm') { location.href = 'supervisor.html'; return; }
    $('login-dialog').close();
    switchUser(res.json.user);
    syncNow();
  }

  async function logout() {
    await syncNow();
    const waiting = pendingCount(getState(), meta);
    if (waiting && !confirm(T(`${waiting} विज़िट अभी सर्वर पर नहीं गईं। लॉग आउट करने पर वे इस फ़ोन से हट जाएँगी। फिर भी लॉग आउट करें?`,
      `${waiting} record(s) have not reached the server yet. Logging out removes them from this phone. Log out anyway?`))) return;
    try { await api('POST', '/api/logout', {}); } catch { /* the cookie still expires; local data is removed below */ }
    // A shared phone: her register does not stay behind after she logs out.
    forget(registerKey(user));
    forget(metaKey(user));
    $('login-dialog').close();
    switchUser(null);
  }

  // Called by the register after every save.
  function changed() {
    if (!user) return;
    render();
    schedule(AFTER_SAVE);
  }

  async function start(config) {
    enabled = accountsAvailable(config);
    render();
    if (!enabled) return;
    $('account').addEventListener('click', () => { $('login-error').textContent = ''; $('login-dialog').showModal(); if (!user) $('login-username').focus(); });
    $('login-form').addEventListener('submit', login);
    $('logout').addEventListener('click', logout);
    $('sync-now').addEventListener('click', syncNow);
    $('login-close').addEventListener('click', () => $('login-dialog').close());
    addEventListener('online', syncNow);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
    setInterval(syncNow, SYNC_EVERY);
    if (!user) return;
    try {
      const me = await api('GET', '/api/me');
      if (me.status === 401) { status = { kind: 'logged-out', at: null }; render(); return; }
      if (me.status === 200 && me.json.user.id !== user.id) { switchUser(null); return; }
    } catch { status = { kind: 'offline', at: null }; render(); return; }
    syncNow();
  }

  return { start, changed, render, get user() { return user; } };
}
