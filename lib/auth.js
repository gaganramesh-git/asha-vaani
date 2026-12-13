// Passwords, session tokens and the session cookie. Built on node:crypto only.
import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_DAYS = 30;
export const COOKIE = 'av_session';

const derive = (password, salt) => new Promise((resolve, reject) =>
  scrypt(password.normalize('NFKC'), salt, 32, SCRYPT, (err, key) => (err ? reject(err) : resolve(key))));

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('base64')}$${(await derive(password, salt)).toString('base64')}`;
}

// Spends the same time on an unknown username, so the reply time does not reveal who has an account.
const DUMMY = `scrypt$${randomBytes(16).toString('base64')}$${randomBytes(32).toString('base64')}`;
export async function verifyPassword(password, stored = DUMMY) {
  const [scheme, salt, hash] = String(stored).split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await derive(password, Buffer.from(salt, 'base64'));
  return expected.length === actual.length && timingSafeEqual(expected, actual) && stored !== DUMMY;
}

export const newToken = () => randomBytes(32).toString('base64url');
// Only a hash of the token is stored, so a copied database cannot be used to log in.
export const hashToken = token => createHash('sha256').update(token).digest('base64url');

export function readCookie(req) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return rest.join('=');
  }
  return null;
}

export function sessionCookie(token, { secure }) {
  const base = `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/`;
  return `${base}; Max-Age=${token ? SESSION_DAYS * 86400 : 0}${secure ? '; Secure' : ''}`;
}

// After five wrong passwords for one username in 15 minutes, logins for it are refused for 15 minutes.
export function loginLimiter({ max = 5, windowMs = 15 * 60_000, now }) {
  const failures = new Map();
  const recent = key => (failures.get(key) ?? []).filter(t => now() - t < windowMs);
  return {
    locked: key => recent(key).length >= max,
    fail: key => { failures.set(key, [...recent(key), now()]); },
    clear: key => failures.delete(key),
  };
}
