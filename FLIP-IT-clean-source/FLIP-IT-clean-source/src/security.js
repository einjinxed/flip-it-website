import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export const escapeLike = value => value.replace(/[\\%_]/g, '\\$&');

export function verifyPassword(password, stored) {
  const [scheme, salt, expected] = String(stored || '').split(':');
  if (scheme !== 'scrypt' || !salt || !expected) return false;
  const actual = scryptSync(password, salt, 64);
  const wanted = Buffer.from(expected, 'hex');
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

export function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(part => {
    const index = part.indexOf('=');
    if (index < 0) return ['', ''];
    return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
  }).filter(([key]) => key));
}

export function createSession(userId, sessionDays = 7) {
  const token = randomBytes(32).toString('hex');
  const csrfToken = randomBytes(24).toString('hex');
  const expiresAt = Date.now() + sessionDays * 24 * 60 * 60 * 1000;
  db.prepare('INSERT INTO sessions (token_hash,user_id,csrf_token,expires_at) VALUES (?,?,?,?)')
    .run(sha256(token), userId, csrfToken, expiresAt);
  return { token, csrfToken, expiresAt };
}

export function findSession(token) {
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) return null;
  const session = db.prepare(`SELECT s.id AS session_id,s.csrf_token,s.expires_at,u.id,u.name,u.email,u.phone,u.address,u.role
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?`)
    .get(sha256(token), Date.now());
  return session || null;
}

export function revokeSession(token) {
  if (!token || !/^[a-f0-9]{64}$/i.test(token)) return;
  db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha256(token));
}

export function requireCsrf(req, session) {
  const supplied = req.headers['x-csrf-token'];
  return typeof supplied === 'string' && supplied.length === session.csrf_token.length && timingSafeEqual(Buffer.from(supplied), Buffer.from(session.csrf_token));
}

export function isSafeOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originUrl = new URL(origin);
    const host = req.headers.host;
    return host && originUrl.host.toLowerCase() === String(host).toLowerCase();
  } catch {
    return false;
  }
}

export function sessionCookie(token, maxAge) {
  return `flipit_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
}

export function clearSessionCookie() {
  return `flipit_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;
}
