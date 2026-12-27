import { createRouteHandler, methods, only, jsonBody } from '../../_shared/route.js';
import { initDatabase } from '../../_shared/db.js';
import { validateLinkInput } from '../../_shared/validation.js';
import { createSecurityLogger } from '../../_shared/logger.js';

export const onRequestPost = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.POST])(async ({ request, db, env, sessionAdmin, corsOrigin, log, ip }) => {
    const body = await jsonBody({ request }, 512 * 1024);
    const check = validateLinkInput(body);
    if (!check.ok) {
      log('link_create_fail', { user: sessionAdmin.username, ip, path: '/api/admin/links', status: 400, reason: check.error });
      return new Response(JSON.stringify({ error: check.error }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM links').bind().first().m;
    const d = check.data;
    const info = db
      .prepare(
        `INSERT INTO links (title, subtitle, url, icon, category, is_featured, is_active, sort_order, clicks, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .bind(d.title, d.subtitle, d.url, d.icon, d.category, d.is_featured, d.is_active, maxOrder + 1, Date.now())
      .run();
    const item = db.prepare('SELECT * FROM links WHERE id = ?').bind(Number(info.meta?.last_row_id ?? 0)).first();
    log('link_create_success', { user: sessionAdmin.username, ip, path: '/api/admin/links', status: 201, userId: item.id });
    return new Response(JSON.stringify({ ok: true, item }), {
      status: 201,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
