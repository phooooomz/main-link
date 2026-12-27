import { createRouteHandler, methods, only, jsonBody } from '../../_shared/route.js';
import { initDatabase, recordEvent } from '../../_shared/db.js';
import { validateMessageInput } from '../../_shared/validation.js';
import { createRateLimiter } from '../../_shared/auth.js';
import { createSecurityLogger } from '../../_shared/logger.js';

const messageLimiter = createRateLimiter({ maxAttempts: 6, windowMs: 10 * 60 * 1000 });

export const onRequestPost = createRouteHandler({
  requireAuth: false,
  csrf: false,
  handler: only([methods.POST])(async ({ request, env, corsOrigin, log, ip }) => {
    const db = initDatabase(env);
    const rate = messageLimiter.check(ip);
    if (!rate.allowed) {
      log('rate_limit', { ip, path: '/api/public/messages', status: 429, reason: 'ส่งข้อความถี่เกินไป' });
      return new Response(JSON.stringify({ error: `ส่งข้อความถี่เกินไป กรุณารอ ${rate.retryAfterSec} วินาที` }), {
        status: 429,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const body = await jsonBody({ request }, 16384);
    if (typeof body.website === 'string' && body.website.trim() !== '') {
      messageLimiter.hit(ip);
      return new Response(JSON.stringify({ ok: true }), {
        status: 201,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const check = validateMessageInput(body);
    if (!check.ok) {
      return new Response(JSON.stringify({ error: check.error }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    messageLimiter.hit(ip);
    const info = db
      .prepare(
        'INSERT INTO messages (sender_name, sender_contact, body, is_read, created_at) VALUES (?, ?, ?, 0, ?)'
      )
      .bind(check.data.sender_name, check.data.sender_contact, check.data.body, Date.now())
      .run();
    log('message_received', { ip, path: '/api/public/messages', status: 201 });
    return new Response(JSON.stringify({ ok: true, id: Number(info.meta?.last_row_id ?? info.lastInsertRowid ?? 0) }), {
      status: 201,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
