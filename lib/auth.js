import crypto from 'crypto';

const COOKIE = 'greenland_admin';

function secret() {
  return process.env.ADMIN_SESSION_SECRET || '';
}

function sign(value) {
  return crypto.createHmac('sha256', secret()).update(value).digest('base64url');
}

export function createAdminToken() {
  if (!secret()) throw new Error('ADMIN_SESSION_SECRET is not configured');
  if (process.env.NODE_ENV === 'production' && secret().length < 32) throw new Error('ADMIN_SESSION_SECRET must be at least 32 characters in production');
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  const body = Buffer.from(JSON.stringify({ exp })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifyAdminToken(token) {
  try {
    if (!token || !secret()) return false;
    const [body, signature] = token.split('.');
    if (!body || !signature) return false;
    const expected = sign(body);
    if (signature.length !== expected.length) return false;
    if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false;
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return Number(payload.exp) > Date.now();
  } catch {
    return false;
  }
}

export function isAdminRequest(request) {
  return verifyAdminToken(request.cookies.get(COOKIE)?.value);
}

export const adminCookieName = COOKIE;
