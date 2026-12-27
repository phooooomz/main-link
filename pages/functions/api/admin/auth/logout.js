import { createRouteHandler, methods, only, jsonBody } from '../../../_shared/route.js';
import { initDatabase } from '../../../_shared/db.js';
import { loadConfig } from '../../../_shared/config.js';
import { getSessionAdmin, deleteSession, serializeCookie, isSecureRequest } from '../../../_shared/auth.js';
import { createSecurityLogger } from '../../../_shared/logger.js';

export const onRequestPost = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.POST])(async ({ db, env, sessionAdmin, corsOrigin, log, ip }) => {
    const config = loadConfig(env);
    if (sessionAdmin) {
      await deleteSession(db, sessionAdmin.tokenHash);
      log('logout', { user: sessionAdmin.username, ip, path: '/api/admin/auth/logout', status: 200 });
    }
    const secure = config.isProd && isSecureRequest(request, config.isProd, config.trustProxy);
    const cookie = serializeCookie(config.sessionCookieName, '', { maxAgeSeconds: 0, secure });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Set-Cookie': cookie,
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
