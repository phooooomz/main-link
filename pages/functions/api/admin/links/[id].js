import { createRouteHandler, methods, only, jsonBody } from '../../../_shared/route.js';
import { initDatabase } from '../../../_shared/db.js';
import { validateLinkInput } from '../../../_shared/validation.js';
import { parsePositiveId } from '../../../_shared/utils.js';
import { createSecurityLogger } from '../../../_shared/logger.js';

export const onRequestPut = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.PUT])(async ({ request, db, env, sessionAdmin, corsOrigin, log, ip, context }) => {
    const id = parsePositiveId(context.params?.id);
    if (!id) {
      return new Response(JSON.stringify({ error: 'รหัสลิงก์ไม่ถูกต้อง' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const exists = db.prepare('SELECT id FROM links WHERE id = ?').bind(id).first();
    if (!exists) {
      return new Response(JSON.stringify({ error: 'ไม่พบลิงก์นี้' }), {
        status: 404,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const body = await jsonBody({ request }, 512 * 1024);
    const check = validateLinkInput(body);
    if (!check.ok) {
      return new Response(JSON.stringify({ error: check.error }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const d = check.data;
    db.prepare(
      `UPDATE links SET title = ?, subtitle = ?, url = ?, icon = ?, category = ?, is_featured = ?, is_active = ? WHERE id = ?`
    )
      .bind(d.title, d.subtitle, d.url, d.icon, d.category, d.is_featured, d.is_active, id)
      .run();
    const item = db.prepare('SELECT * FROM links WHERE id = ?').bind(id).first();
    log('link_update_success', { user: sessionAdmin.username, ip, path: '/api/admin/links/:id', status: 200, userId: id });
    return new Response(JSON.stringify({ ok: true, item }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});

export const onRequestDelete = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.DELETE])(async ({ db, env, sessionAdmin, corsOrigin, log, ip, context }) => {
    const id = parsePositiveId(context.params?.id);
    if (!id) {
      return new Response(JSON.stringify({ error: 'รหัสลิงก์ไม่ถูกต้อง' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    db.prepare('DELETE FROM links WHERE id = ?').bind(id).run();
    log('link_delete_success', { user: sessionAdmin.username, ip, path: '/api/admin/links/:id', status: 200, userId: id });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
