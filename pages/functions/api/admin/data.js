import { createRouteHandler, methods, only } from '../../_shared/route.js';
import { initDatabase } from '../../_shared/db.js';
import { createSecurityLogger } from '../../_shared/logger.js';

export const onRequestGet = createRouteHandler({
  requireAuth: true,
  csrf: false,
  handler: only([methods.GET])(async ({ db, env, sessionAdmin, corsOrigin, log }) => {
    const profile = db.prepare('SELECT * FROM profile WHERE id = 1').bind().first();
    const links = db.prepare('SELECT * FROM links ORDER BY sort_order ASC, id ASC').bind().all();
    const socials = db.prepare('SELECT * FROM socials ORDER BY sort_order ASC, id ASC').bind().all();
    const highlights = db.prepare('SELECT * FROM highlights ORDER BY sort_order ASC, id ASC').bind().all();
    const messages = db
      .prepare('SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 200')
      .bind()
      .all();
    log('admin_export_data', { user: sessionAdmin.username, path: '/api/admin/data', status: 200 });
    return new Response(JSON.stringify({ profile, links, socials, highlights, messages }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
