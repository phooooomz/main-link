// Route handler wrapper สำหรับ Cloudflare Pages Functions
// จัดการ method guard, session require, CSRF origin check, และ error response แบบรวม

import { sendJson, errorJson, originAllowed, readJsonBody, getClientIp, pathOnly } from './utils.js';
import { createSecurityLogger } from './logger.js';
import { getSessionAdmin } from './auth.js';

export function createRouteHandler({ config, db, log, requireAuth = false, csrf = false, handler }) {
  return async function onRequest(context) {
    const { request, env } = context;
    const method = request.method;
    const pathname = new URL(request.url).pathname;
    const ip = getClientIp(request, config.trustProxy);
    let corsOrigin = null;

    const origin = request.headers.get('origin');
    if (origin && originAllowed(origin, config.allowedOrigins, request, config)) {
      corsOrigin = origin;
    }

    try {
      // ---------- Require auth ----------
      let sessionAdmin = null;
      if (requireAuth) {
        sessionAdmin = await getSessionAdmin(db, request.headers.get('cookie'), config.sessionCookieName);
        if (!sessionAdmin) {
          log('admin_denied', { ip, path: pathOnly(request.url), status: 401, reason: 'ไม่มีเซสชันหรือเซสชันหมดอายุ' });
          return errorJson(new Response(), 401, 'กรุณาเข้าสู่ระบบก่อน', { corsOrigin });
        }
      }

      // ---------- CSRF (state-changing) ----------
      const isStateChanging = method !== 'GET' && method !== 'HEAD';
      if (csrf && isStateChanging && !originAllowed(origin, config.allowedOrigins, request, config)) {
        log('csrf_reject', { user: sessionAdmin?.username, ip, path: pathname, status: 403, reason: 'ไม่มี Origin/Referer ที่อนุญาต' });
        return errorJson(new Response(), 403, 'คำขอนี้ไม่ได้รับอนุญาต (CSRF)', { corsOrigin });
      }

      // ---------- Run handler ----------
      return await handler({ request, env, context, sessionAdmin, corsOrigin, log, ip });
    } catch (err) {
      const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
      if (status >= 500) {
        log('server_error', { ip, path: pathname, status, reason: String(err?.message || err) });
        // eslint-disable-next-line no-console
        console.error('[API Error]', method, pathname, err);
      } else {
        log('client_error', { user: sessionAdmin?.username, ip, path: pathname, status, reason: err?.message });
      }
      return errorJson(
        new Response(),
        status,
        status >= 500 ? 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' : err.message,
        { corsOrigin }
      );
    }
  };
}

export const methods = {
  GET: 'GET',
  POST: 'POST',
  PUT: 'PUT',
  PATCH: 'PATCH',
  DELETE: 'DELETE',
};

export function only(allowedMethods) {
  return function (handler) {
    return async function (ctx) {
      if (!allowedMethods.includes(ctx.request.method)) {
        return errorJson(new Response(), 405, 'Method Not Allowed', { corsOrigin: ctx.corsOrigin });
      }
      return handler(ctx);
    };
  };
}

export async function jsonBody(ctx, maxBytes) {
  return readJsonBody(ctx.request, maxBytes);
}
