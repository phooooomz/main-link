import { createRouteHandler, methods, only } from '../../_shared/route.js';
import { initDatabase, getDashboardStats, todayKey } from '../../_shared/db.js';
import { createSecurityLogger } from '../../_shared/logger.js';

export const onRequestGet = createRouteHandler({
  requireAuth: true,
  csrf: false,
  handler: only([methods.GET])(async ({ db, env, sessionAdmin, corsOrigin, log }) => {
    const payload = {
      exportedAt: new Date().toISOString(),
      profile: db.prepare('SELECT * FROM profile WHERE id = 1').bind().first(),
      links: db.prepare('SELECT * FROM links ORDER BY sort_order ASC, id ASC').bind().all(),
      socials: db.prepare('SELECT * FROM socials ORDER BY sort_order ASC, id ASC').bind().all(),
      highlights: db.prepare('SELECT * FROM highlights ORDER BY sort_order ASC, id ASC').bind().all(),
      messages: db.prepare('SELECT * FROM messages ORDER BY created_at DESC, id DESC').bind().all(),
      stats: getDashboardStats(db),
    };
    log('admin_export', { user: sessionAdmin.username, path: '/api/admin/export', status: 200 });
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="biolink-backup-${todayKey()}.json"`,
        'Cache-Control': 'no-store',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
