import { createRouteHandler, methods, only, jsonBody } from '../../_shared/route.js';
import { initDatabase, recordEvent } from '../../_shared/db.js';

export const onRequestPost = createRouteHandler({
  requireAuth: false,
  csrf: false,
  handler: only([methods.POST])(async ({ request, env, corsOrigin, log, ip }) => {
    const db = initDatabase(env);
    const body = await jsonBody({ request }, 4096);
    if (body.event === 'page_view') {
      recordEvent(db, 'page_view', null);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    return new Response(JSON.stringify({ error: 'Unknown event' }), {
      status: 400,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
