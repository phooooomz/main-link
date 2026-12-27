import { createRouteHandler, methods, only, jsonBody } from '../../_shared/route.js';
import { initDatabase } from '../../_shared/db.js';
import { validateProfileInput } from '../../_shared/validation.js';
import { createSecurityLogger } from '../../_shared/logger.js';

export const onRequestPut = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.PUT])(async ({ request, db, env, sessionAdmin, corsOrigin, log, ip }) => {
    const body = await jsonBody({ request }, 512 * 1024);
    const check = validateProfileInput(body);
    if (!check.ok) {
      log('profile_update_fail', { user: sessionAdmin.username, ip, path: '/api/admin/profile', status: 400, reason: check.error });
      return new Response(JSON.stringify({ error: check.error }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const d = check.data;
    db.prepare(
      `UPDATE profile SET
         display_name = ?, handle = ?, bio = ?, avatar_url = ?,
         status_text = ?, status_active = ?, verified = ?,
         seo_title = ?, footer_text = ?,
         contact_email = ?, contact_phone = ?, contact_line = ?, contact_location = ?,
         updated_at = ?
       WHERE id = 1`
    )
      .bind(
        d.display_name,
        d.handle,
        d.bio,
        d.avatar_url,
        d.status_text,
        d.status_active,
        d.verified,
        d.seo_title,
        d.footer_text,
        d.contact_email,
        d.contact_phone,
        d.contact_line,
        d.contact_location,
        Date.now()
      )
      .run();
    const profile = db.prepare('SELECT * FROM profile WHERE id = 1').bind().first();
    log('profile_update_success', { user: sessionAdmin.username, ip, path: '/api/admin/profile', status: 200 });
    return new Response(JSON.stringify({ ok: true, profile }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
