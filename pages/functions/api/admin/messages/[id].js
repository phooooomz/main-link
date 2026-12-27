import { createRouteHandler, methods, only, jsonBody } from '../../../_shared/route.js';
import { initDatabase } from '../../../_shared/db.js';
import { parsePositiveId } from '../../../_shared/utils.js';
import { createSecurityLogger } from '../../../_shared/logger.js';

export const onRequestPatch = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.PATCH])(async ({ request, db, env, sessionAdmin, corsOrigin, log, ip, context }) => {
    const id = parsePositiveId(context.params?.id);
    if (!id) {
      return new Response(JSON.stringify({ error: 'รหัสข้อความไม่ถูกต้อง' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const body = await jsonBody({ request }, 4096);
    const isRead = body.is_read ? 1 : 0;
    db.prepare('UPDATE messages SET is_read = ? WHERE id = ?').bind(isRead, id).run();
    log('message_mark', { user: sessionAdmin.username, ip, path: '/api/admin/messages/:id', status: 200, userId: id });
    return new Response(JSON.stringify({ ok: true }), {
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
      return new Response(JSON.stringify({ error: 'รหัสข้อความไม่ถูกต้อง' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    db.prepare('DELETE FROM messages WHERE id = ?').bind(id).run();
    log('message_delete', { user: sessionAdmin.username, ip, path: '/api/admin/messages/:id', status: 200, userId: id });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
