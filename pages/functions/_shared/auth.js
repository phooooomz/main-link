// Authentication helpers for Cloudflare Workers / Pages Functions
// ใช้ Web Crypto API (PBKDF2 + SHA-256) แทน node:crypto scrypt ซึ่งไม่มีบน Workers Runtime

const ENC = new TextEncoder();
const PBKDF2_ITERATIONS = 600_000;

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex) {
  return Uint8Array.from(hex.match(/.{1,2}/g) || [], (byte) => parseInt(byte, 16));
}

export async function hashPassword(password) {
  if (typeof password !== 'string') throw new Error('password must be a string');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey('raw', ENC.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  const derivedKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
  const raw = await crypto.subtle.exportKey('raw', derivedKey);
  return `pbkdf2:${toHex(salt)}:${toHex(raw)}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const salt = fromHex(parts[1]);
  const expectedHex = parts[2];
  try {
    const keyMaterial = await crypto.subtle.importKey('raw', ENC.encode(password), 'PBKDF2', false, [
      'deriveKey',
    ]);
    const derivedKey = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      keyMaterial,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify']
    );
    const raw = await crypto.subtle.exportKey('raw', derivedKey);
    const actualHex = toHex(raw);
    // timing-safe comparison
    if (actualHex.length !== expectedHex.length) return false;
    let result = 0;
    for (let i = 0; i < actualHex.length; i++) {
      result |= actualHex.charCodeAt(i) ^ expectedHex.charCodeAt(i);
    }
    return result === 0;
  } catch {
    return false;
  }
}

export function burnPasswordCheck(password) {
  void verifyPassword(typeof password === 'string' ? password : '', 'pbkdf2:' + '0'.repeat(32) + ':' + '0'.repeat(64));
}

export function generateSessionToken() {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashSessionToken(token) {
  const buf = await crypto.subtle.digest('SHA-256', ENC.encode(String(token)));
  return toHex(buf);
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

export function serializeCookie(
  name,
  value,
  { maxAgeSeconds = 0, secure = false, httpOnly = true, sameSite = 'Lax', path = '/' } = {}
) {
  const segments = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    `Max-Age=${Math.floor(maxAgeSeconds)}`,
  ];
  if (httpOnly) segments.push('HttpOnly');
  if (sameSite) segments.push(`SameSite=${sameSite}`);
  if (secure) segments.push('Secure');
  return segments.join('; ');
}

// คำขอนี้เป็น HTTPS จริงหรือไม่ (อ่านจาก x-forwarded-proto ที่ Cloudflare ตั้งให้เสมอ)
export function isSecureRequest(req, _isProd, trustProxy = false) {
  if (trustProxy) {
    const forwarded = req.headers?.['x-forwarded-proto'];
    if (typeof forwarded === 'string' && forwarded.split(',')[0].trim() === 'https') {
      return true;
    }
  }
  // Cloudflare Pages เสมอส่งผ่าน HTTPS บนโดเมนจริง
  const proto = req.headers?.['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return false;
}

export async function createSession(db, adminId, ttlMs) {
  const token = generateSessionToken();
  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  const expiresAt = now + ttlMs;

  runPrepared(db, 'DELETE FROM sessions WHERE expires_at <= ?', [now]);
  runPrepared(
    db,
    'INSERT INTO sessions (token_hash, admin_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
    [tokenHash, adminId, expiresAt, now]
  );

  return { token, expiresAt };
}

export async function getSessionAdmin(db, cookieHeader, cookieName) {
  const cookies = parseCookies(cookieHeader);
  const token = cookies[cookieName];
  if (!token || token.length < 20 || token.length > 200) return null;

  const tokenHash = await hashSessionToken(token);
  const now = Date.now();
  const row = firstPrepared(
    db,
    `SELECT s.id AS session_id, s.expires_at, a.id AS admin_id, a.username
     FROM sessions s
     JOIN admins a ON a.id = s.admin_id
     WHERE s.token_hash = ?`,
    [tokenHash]
  );

  if (!row) return null;
  if (row.expires_at <= now) {
    runPrepared(db, 'DELETE FROM sessions WHERE id = ?', [row.session_id]);
    return null;
  }
  return {
    sessionId: row.session_id,
    adminId: row.admin_id,
    username: row.username,
    tokenHash,
  };
}

export async function deleteSession(db, tokenHash) {
  if (!tokenHash) return;
  runPrepared(db, 'DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
}

export function createRateLimiter({ maxAttempts = 5, windowMs = 15 * 60 * 1000 } = {}) {
  const buckets = new Map();

  function prune(now) {
    if (buckets.size < 500) return;
    for (const [key, entry] of buckets) {
      if (entry.resetAt <= now) buckets.delete(key);
    }
  }

  return {
    check(key, now = Date.now()) {
      prune(now);
      const entry = buckets.get(key);
      if (!entry || entry.resetAt <= now) {
        return { allowed: true, remaining: maxAttempts, retryAfterSec: 0 };
      }
      if (entry.count >= maxAttempts) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
        };
      }
      return { allowed: true, remaining: maxAttempts - entry.count, retryAfterSec: 0 };
    },
    hit(key, now = Date.now()) {
      prune(now);
      const entry = buckets.get(key);
      if (!entry || entry.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + windowMs });
        return 1;
      }
      entry.count += 1;
      return entry.count;
    },
    reset(key) {
      buckets.delete(key);
    },
  };
}

// D1 prepared statement helpers (env.DB.prepare(sql).bind(...))
function firstPrepared(db, sql, params = []) {
  return db.prepare(sql).bind(...params).first();
}
function runPrepared(db, sql, params = []) {
  return db.prepare(sql).bind(...params).run();
}
