import { createRouteHandler, methods, only, jsonBody } from '../../../_shared/route.js';
import { initDatabase } from '../../../_shared/db.js';
import { createSecurityLogger } from '../../../_shared/logger.js';

export const onRequestGet = createRouteHandler({
  requireAuth: false,
  csrf: false,
  handler: only([methods.GET])(async ({ db, env, sessionAdmin, corsOrigin, log }) => {
    const adminCount = db
      .prepare('SELECT COUNT(*) AS count FROM admins')
      .bind()
      .first().count;
    return new Response(
      JSON.stringify({
        setupRequired: adminCount === 0,
        authenticated: Boolean(sessionAdmin),
        username: sessionAdmin?.username || null,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      }
    );
  }),
});
