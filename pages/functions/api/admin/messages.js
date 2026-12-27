import { createRouteHandler, methods, only } from '../../_shared/route.js';
import { initDatabase } from '../../_shared/db.js';
import { createSecurityLogger } from '../../_shared/logger.js';

export const onRequestGet = createRouteHandler({
  requireAuth: true,
  csrf: false,
  handler: only([methods.GET])(async ({ db, env, sessionAdmin, corsOrigin, log }) => {
    const messages = db
      .prepare('SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 200')
      .bind()
      .all();
    log('admin_inbox', { user: sessionAdmin.username, path: '/api/admin/messages', status: 200 });
    return new Response(JSON.stringify({ messages }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
