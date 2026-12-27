import { createRouteHandler, methods, only, jsonBody } from '../../../_shared/route.js';
import { initDatabase } from '../../../_shared/db.js';
import { loadConfig } from '../../../_shared/config.js';
import { verifyPassword, burnPasswordCheck, createSession, serializeCookie, isSecureRequest } from '../../../_shared/auth.js';
import { createSecurityLogger } from '../../../_shared/logger.js';

const loginLimiterByUser = new Map();
const loginLimiterByIp = new Map();

function limiterCheck(map, key, maxAttempts, windowMs, now = Date.now()) {
  const entry = map.get(key);
  if (!entry || entry.resetAt <= now) return { allowed: true, remaining: maxAttempts, retryAfterSec: 0, map, key };
  if (entry.count >= maxAttempts) {
    return { allowed: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { allowed: true, remaining: maxAttempts - entry.count, retryAfterSec: 0 };
}

function limiterHit(map, key, maxAttempts, windowMs, now = Date.now()) {
  const entry = map.get(key);
  if (!entry || entry.resetAt <= now) {
    map.set(key, { count: 1, resetAt: now + windowMs });
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

function limiterReset(map, key) {
  map.delete(key);
}

export const onRequestPost = createRouteHandler({
  requireAuth: false,
  csrf: true,
  handler: only([methods.POST])(async ({ request, env, corsOrigin, log, ip }) => {
    const db = initDatabase(env);
    const config = loadConfig(env);
    const body = await jsonBody({ request }, 8192);
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase().slice(0, 64) : '';
    const password = typeof body.password === 'string' ? body.password : '';

    const ipRate = limiterCheck(loginLimiterByIp, ip, 20, 15 * 60 * 1000);
    const userRate = limiterCheck(loginLimiterByUser, username || '(empty)', 5, 15 * 60 * 1000);
    if (!ipRate.allowed || !userRate.allowed) {
      const retry = Math.max(ipRate.retryAfterSec || 0, userRate.retryAfterSec || 0);
      log('rate_limit', { user: username, ip, path: '/api/admin/auth/login', status: 429, reason: 'ลองเข้าสู่ระบบผิดเกินกำหนด' });
      return new Response(JSON.stringify({ error: `ลองเข้าสู่ระบบผิดหลายครั้ง กรุณารอ ${retry} วินาที` }), {
        status: 429,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }

    const admin = db.prepare('SELECT id, username, password_hash FROM admins WHERE username = ?').bind(username).first();
    burnPasswordCheck(password);

    if (!admin || !(await verifyPassword(password, admin.password_hash))) {
      limiterHit(loginLimiterByIp, ip, 20, 15 * 60 * 1000);
      limiterHit(loginLimiterByUser, username || '(empty)', 5, 15 * 60 * 1000);
      log('login_fail', { user: username || '(empty)', ip, path: '/api/admin/auth/login', status: 401, reason: 'รหัสผ่านไม่ถูกต้อง' });
      return new Response(JSON.stringify({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' }), {
        status: 401,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }

    limiterReset(loginLimiterByUser, username || '(empty)');
    const session = await createSession(db, admin.id, config.sessionTtlMs);
    const secure = config.isProd && isSecureRequest(request, config.isProd, config.trustProxy);
    const cookie = serializeCookie(config.sessionCookieName, session.token, {
      maxAgeSeconds: config.sessionTtlMs / 1000,
      secure,
    });
    log('login_success', { user: admin.username, ip, path: '/api/admin/auth/login', status: 200 });
    return new Response(JSON.stringify({ ok: true, username: admin.username }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': cookie,
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
