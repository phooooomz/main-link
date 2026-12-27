import { createRouteHandler, methods, only } from '../../_shared/route.js';
import { initDatabase, getDashboardStats } from '../../_shared/db.js';
import { createSecurityLogger } from '../../_shared/logger.js';

export const onRequestGet = createRouteHandler({
  requireAuth: true,
  csrf: false,
  handler: only([methods.GET])(async ({ db, env, sessionAdmin, corsOrigin, log }) => {
    log('admin_dashboard', { user: sessionAdmin.username, path: '/api/admin/dashboard', status: 200 });
    return new Response(JSON.stringify(getDashboardStats(db)), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
