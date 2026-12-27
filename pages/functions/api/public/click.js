import { createRouteHandler, methods, only, jsonBody } from '../../_shared/route.js';
import { initDatabase, recordEvent } from '../../_shared/db.js';
import { parsePositiveId } from '../../_shared/utils.js';
import { createSecurityLogger } from '../../_shared/logger.js';

const CLICK_TARGETS = {
  link: { table: 'links', event: 'link_click' },
  social: { table: 'socials', event: 'social_click' },
  highlight: { table: 'highlights', event: 'highlight_click' },
};

export const onRequestPost = createRouteHandler({
  requireAuth: false,
  csrf: false,
  handler: only([methods.POST])(async ({ request, env, corsOrigin, log, ip }) => {
    const db = initDatabase(env);
    const body = await jsonBody({ request }, 1024);
    const target = CLICK_TARGETS[body.type];
    const id = parsePositiveId(body.id);
    if (!target || !id) {
      return new Response(JSON.stringify({ error: 'ข้อมูลการคลิกไม่ถูกต้อง' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const row = db
      .prepare(`SELECT id FROM ${target.table} WHERE id = ? AND is_active = 1`)
      .bind(id)
      .first();
    if (!row) {
      return new Response(JSON.stringify({ error: 'ไม่พบรายการนี้' }), {
        status: 404,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    db.prepare(`UPDATE ${target.table} SET clicks = clicks + 1 WHERE id = ?`).bind(id).run();
    recordEvent(db, target.event, id);
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
