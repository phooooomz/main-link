import { createRouteHandler, methods, only } from '../../_shared/route.js';
import { initDatabase } from '../../_shared/db.js';
import { detectImageType } from '../../_shared/validation.js';
import { createSecurityLogger } from '../../_shared/logger.js';

export const onRequestPost = createRouteHandler({
  requireAuth: true,
  csrf: true,
  handler: only([methods.POST])(async ({ request, db, env, sessionAdmin, corsOrigin, log, ip }) => {
    const config = { maxUploadBytes: 2 * 1024 * 1024 }; // 2 MB
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return new Response(JSON.stringify({ error: 'ต้องส่งเป็น multipart/form-data' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const form = await request.formData();
    const file = form.get('file');
    if (!file || !(file instanceof File)) {
      return new Response(JSON.stringify({ error: 'ไม่พบไฟล์รูปภาพ' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > config.maxUploadBytes) {
      return new Response(JSON.stringify({ error: 'ขนาดไฟล์ไม่ถูกต้องหรือเกินกำหนด (สูงสุด 2 MB)' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const detected = detectImageType(new Uint8Array(arrayBuffer));
    if (!detected) {
      log('upload_reject', { user: sessionAdmin.username, ip, path: '/api/admin/upload', status: 400, reason: 'ไฟล์ไม่ใช่รูปภาพจริง' });
      return new Response(JSON.stringify({ error: 'รองรับเฉพาะไฟล์รูปภาพ PNG, JPEG, WebP หรือ GIF ที่ถูกต้อง' }), {
        status: 400,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    if (!env.UPLOADS) {
      return new Response(JSON.stringify({ error: 'ยังไม่ได้ตั้งค่า R2 bucket สำหรับอัปโหลดรูปภาพ' }), {
        status: 501,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
        },
      });
    }
    const filename = `${crypto.randomUUID()}${detected.ext}`;
    await env.UPLOADS.put(filename, arrayBuffer, {
      httpMetadata: { contentType: detected.mime },
    });
    const url = `/uploads/${filename}`;
    log('upload_success', { user: sessionAdmin.username, ip, path: '/api/admin/upload', status: 201 });
    return new Response(JSON.stringify({ ok: true, url, mime: detected.mime }), {
      status: 201,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        ...(corsOrigin ? { 'Access-Control-Allow-Origin': corsOrigin } : {}),
      },
    });
  }),
});
