import { createRouteHandler, methods, only, jsonBody } from '../../_shared/route.js';
import { initDatabase } from '../../_shared/db.js';
import { validateSocialInput } from '../../_shared/validation.js';
import { createSecurityLogger } from '../../_shared/logger.js';

export const onRequestPost = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.POST])(async ({ request, db, env, sessionAdmin, corsOrigin, log, ip }) => {
    const body = await jsonBody({ request }, 512 * 1024);
    const check = validateSocialInput(body);
    if (!check.ok) {
      return new Response(JSON.stringify({ error: check.error }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM socials').bind().first().m;
    const d = check.data;
    const info = db
      .prepare(
        'INSERT INTO socials (platform, label, url, is_active, sort_order, clicks) VALUES (?, ?, ?, ?, ?, 0)'
      )
      .bind(d.platform, d.label, d.url, d.is_active, maxOrder + 1)
      .run();
    const item = db
      .prepare('SELECT * FROM socials WHERE id = ?')
      .bind(Number(info.meta?.last_row_id ?? 0))
      .first();
    log('social_create_success', { user: sessionAdmin.username, ip, path: '/api/admin/socials', status: 201, userId: item.id });
    return new Response(JSON.stringify({ ok: true, item }), {
      status: 201,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
