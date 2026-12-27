import { createRouteHandler, methods, only, jsonBody } from '../../../_shared/route.js';
import { initDatabase } from '../../../_shared/db.js';
import { validateOrderIds } from '../../../_shared/validation.js';
import { createSecurityLogger } from '../../../_shared/logger.js';

export const onRequestPost = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.POST])(async ({ request, db, env, sessionAdmin, corsOrigin, log, ip }) => {
    const body = await jsonBody({ request }, 512 * 1024);
    const check = validateOrderIds(body.ids);
    if (!check.ok) {
      return new Response(JSON.stringify({ error: check.error }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const stmt = db.prepare('UPDATE highlights SET sort_order = ? WHERE id = ?');
    db.prepare('BEGIN').bind().run();
    try {
      check.value.forEach((id, idx) => {
        stmt.bind(idx, id).run();
      });
      db.prepare('COMMIT').bind().run();
      log('reorder', { user: sessionAdmin.username, path: '/api/admin/highlights/reorder', status: 200 });
    } catch (err) {
      db.prepare('ROLLBACK').bind().run();
      throw err;
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
