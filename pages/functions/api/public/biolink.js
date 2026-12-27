import { createRouteHandler, methods, only, jsonBody } from '../../_shared/route.js';
import { initDatabase, getPublicData, recordEvent } from '../../_shared/db.js';

export const onRequestGet = createRouteHandler({
  requireAuth: false,
  csrf: false,
  handler: only([methods.GET])(async ({ env, corsOrigin, log, ip }) => {
    const db = initDatabase(env);
    return new Response(JSON.stringify(getPublicData(db)), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
