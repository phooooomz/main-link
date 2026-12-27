import { createRouteHandler, methods, only, jsonBody } from '../../../_shared/route.js';
import { initDatabase } from '../../../_shared/db.js';
import { loadConfig } from '../../../_shared/config.js';
import { validatePassword } from '../../../_shared/validation.js';
import { verifyPassword, hashPassword } from '../../../_shared/auth.js';
import { createSecurityLogger } from '../../../_shared/logger.js';

export const onRequestPost = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.POST])(async ({ request, db, env, sessionAdmin, corsOrigin, log, ip }) => {
    const config = loadConfig(env);
    const body = await jsonBody({ request }, 8192);
    const current = typeof body.current_password === 'string' ? body.current_password : '';
    const nextPass = validatePassword(body.new_password);
    if (!nextPass.ok) {
      log('password_change_fail', { user: sessionAdmin.username, ip, path: '/api/admin/auth/password', status: 400, reason: nextPass.error });
      return new Response(JSON.stringify({ error: nextPass.error }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const adminRow = db
      .prepare('SELECT id, password_hash FROM admins WHERE id = ?')
      .bind(sessionAdmin.adminId)
      .first();
    if (!adminRow || !(await verifyPassword(current, adminRow.password_hash))) {
      log('password_change_fail', { user: sessionAdmin.username, ip, path: '/api/admin/auth/password', status: 400, reason: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' });
      return new Response(JSON.stringify({ error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    db.prepare('UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?')
      .bind(await hashPassword(nextPass.value), Date.now(), adminRow.id)
      .run();
    db.prepare('DELETE FROM sessions WHERE admin_id = ? AND token_hash != ?')
      .bind(adminRow.id, sessionAdmin.tokenHash)
      .run();
    log('password_change_success', { user: sessionAdmin.username, ip, path: '/api/admin/auth/password', status: 200 });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
