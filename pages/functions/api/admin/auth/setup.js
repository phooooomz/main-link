import { createRouteHandler, methods, only, jsonBody } from '../../../_shared/route.js';
import { initDatabase } from '../../../_shared/db.js';
import { loadConfig } from '../../../_shared/config.js';
import { validateUsername, validatePassword } from '../../../_shared/validation.js';
import { hashPassword, createSession, serializeCookie, isSecureRequest } from '../../../_shared/auth.js';
import { createSecurityLogger } from '../../../_shared/logger.js';

export const onRequestPost = createRouteHandler({
  requireAuth: false,
  csrf: true,
  handler: only([methods.POST])(async ({ request, env, corsOrigin, log, ip }) => {
    const db = initDatabase(env);
    const adminCount = db.prepare('SELECT COUNT(*) AS count FROM admins').bind().first().count;
    if (adminCount > 0) {
      log('setup_reject', { ip, path: '/api/admin/auth/setup', status: 409, reason: 'มีบัญชีแอดมินแล้ว' });
      return new Response(JSON.stringify({ error: 'ระบบถูกตั้งค่าบัญชีแอดมินเรียบร้อยแล้ว' }), {
        status: 409,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const body = await jsonBody({ request }, 8192);
    const u = validateUsername(body.username);
    if (!u.ok) {
      log('setup_fail', { ip, path: '/api/admin/auth/setup', status: 400, reason: u.error });
      return new Response(JSON.stringify({ error: u.error }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const p = validatePassword(body.password);
    if (!p.ok) {
      log('setup_fail', { ip, path: '/api/admin/auth/setup', status: 400, reason: p.error });
      return new Response(JSON.stringify({ error: p.error }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const now = Date.now();
    const result = db
      .prepare(
        'INSERT INTO admins (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)'
      )
      .bind(u.value, await hashPassword(p.value), now, now)
      .run();
    const config = loadConfig(env);
    const adminId = Number(result.meta?.last_row_id ?? 0);
    const session = await createSession(db, adminId, config.sessionTtlMs);
    const secure = config.isProd && isSecureRequest(request, config.isProd, config.trustProxy);
    const cookie = serializeCookie(config.sessionCookieName, session.token, {
      maxAgeSeconds: config.sessionTtlMs / 1000,
      secure,
    });

    log('setup_success', { user: u.value, ip, path: '/api/admin/auth/setup', status: 201 });
    return new Response(JSON.stringify({ ok: true, username: u.value }), {
      status: 201,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': cookie,
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
