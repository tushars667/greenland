import crypto from 'crypto';

export function clientError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  error.publicMessage = message;
  return error;
}

export function safeApiError(error, fallback = 'Request failed.', defaultStatus = 500) {
  if (error?.publicMessage) {
    return { message: error.publicMessage, status: error.status || 400 };
  }
  console.error(error);
  if (process.env.NODE_ENV !== 'production' && error?.message) {
    return { message: error.message, status: error.status || defaultStatus };
  }
  return { message: fallback, status: error?.status || defaultStatus };
}

export function assertJsonRequest(request, maxBytes = 16 * 1024) {
  const type = request.headers.get('content-type') || '';
  if (!type.toLowerCase().includes('application/json')) {
    throw clientError('Expected a JSON request.', 415);
  }
  const length = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(length) && length > maxBytes) {
    throw clientError('Request is too large.', 413);
  }
}

export function assertSameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return;
  let expected;
  try {
    expected = new URL(request.url).origin;
  } catch {
    throw clientError('Invalid request origin.', 403);
  }
  if (origin !== expected) {
    throw clientError('Request origin rejected.', 403);
  }
}

export function cleanText(value, max = 120) {
  return String(value || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function rateSecret() {
  return process.env.RATE_LIMIT_SECRET || process.env.ADMIN_SESSION_SECRET || 'greenland-local-rate-limit';
}

function hashIdentity(value) {
  return crypto.createHmac('sha256', rateSecret()).update(String(value)).digest('hex');
}

export function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for') || '';
  const ip = forwarded.split(',')[0]?.trim() || request.headers.get('x-real-ip') || 'local';
  return ip.slice(0, 128);
}

export async function enforceRateLimit(client, request, {
  action,
  limit,
  windowSeconds,
  identity = null,
  message = 'Too many requests. Please wait a few minutes and try again.'
}) {
  const rawIdentity = identity || clientIp(request);
  const keyHash = hashIdentity(`${action}:${rawIdentity}`);
  const bucketMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(Date.now() / bucketMs) * bucketMs).toISOString();

  const { rows: [row] } = await client.query(`
    INSERT INTO rate_limits(action,key_hash,window_start,hits)
    VALUES($1,$2,$3,1)
    ON CONFLICT(action,key_hash,window_start)
    DO UPDATE SET hits=rate_limits.hits+1
    RETURNING hits
  `, [action, keyHash, windowStart]);

  if (Number(row?.hits || 0) > limit) {
    throw clientError(message, 429);
  }
}
