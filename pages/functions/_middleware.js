// Cloudflare Pages Functions Middleware
// รันทุก request ก่อน route handlers:
//   - เสิร์ฟ static assets ของหน้าแอดมินจาก server/views/admin/ (ผ่าน env.ASSETS)
//   - ตั้งค่า security headers ให้ทุก response ที่ผ่าน function
//   - จัดการ CORS preflight (OPTIONS)
//   - บังคับ HTTPS ตาม config (ถ้าเปิด FORCE_HTTPS)

import { loadConfig } from './_shared/config.js';
import { createSecurityLogger } from './_shared/logger.js';
import { originAllowed, sendJson, errorJson } from './_shared/utils.js';

const BLOCKED_PREFIXES = [
  '/.env',
  '/.git/',
  '/server/',
  '/scripts/',
  '/tests/',
  '/docs/',
  '/node_modules/',
  '/data/',
  '/uploads/..',
];
const BLOCKED_EXTENSIONS = ['.db', '.db-shm', '.db-wal', '.sqlite', '.log', '.env', '.gitignore'];

function isBlocked(pathname) {
  const lower = pathname.toLowerCase();
  for (const prefix of BLOCKED_PREFIXES) {
    if (lower === prefix || lower.startsWith(prefix)) return true;
  }
  const ext = pathname.slice(pathname.lastIndexOf('.')).toLowerCase();
  if (BLOCKED_EXTENSIONS.includes(ext)) return true;
  if (lower.includes('/uploads/..') || lower.includes('%2e%2e')) return true;
  return false;
}

// เส้นทางหน้าแอดมิน (static assets) จริงอยู่ใน server/views/admin/
const ADMIN_ASSET_MAP = {
  '/admin': '/server/views/admin/index.html',
  '/admin/': '/server/views/admin/index.html',
  '/admin/index.html': '/server/views/admin/index.html',
  '/admin/admin.js': '/server/views/admin/admin.js',
  '/admin/admin.css': '/server/views/admin/admin.css',
  '/admin/icons.js': '/server/views/admin/icons.js',
};

function setSecurityHeaders(headers, { isProd = false } = {}) {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set(
    'Content-Security-Policy',
    "default-src 'self'; " +
      "img-src 'self' https: http: data:; " +
      "style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; " +
      "font-src 'self' https://fonts.gstatic.com data:; " +
      "script-src 'self'; " +
      "connect-src 'self'; " +
      "frame-ancestors 'none'; " +
      "base-uri 'self'; " +
      "form-action 'self'"
  );
  if (isProd) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const config = loadConfig(env);
  const log = createSecurityLogger();
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method;

  // ป้องกันการเข้าถึงไฟล์ละเอียด / โฟลเดอร์ภายใน
  if (isBlocked(pathname)) {
    return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  // เสิร์ฟ static assets ของหน้าแอดมินจาก server/views/admin/
  if (pathname in ADMIN_ASSET_MAP && env.ASSETS) {
    const assetPath = ADMIN_ASSET_MAP[pathname];
    const assetResponse = await env.ASSETS.fetch(new Request('http://localhost' + assetPath));
    if (assetResponse.status === 200) {
      const headers = new Headers(assetResponse.headers);
      setSecurityHeaders(headers, { isProd: config.isProd });
      return new Response(assetResponse.body, { status: 200, headers });
    }
    // ถ้าไม่พบใน assets ให้ตกเข้า next ตามปกติ (จะได้ 404 จาก Pages assets)
  }

  const response = await next();

  const headers = new Headers(response.headers);
  setSecurityHeaders(headers, { isProd: config.isProd });

  // CORS สำหรับ API
  if (pathname.startsWith('/api/')) {
    const origin = request.headers.get('origin');
    let corsOrigin = null;
    if (origin && originAllowed(origin, config.allowedOrigins, request, config)) {
      corsOrigin = origin;
      headers.set('Access-Control-Allow-Origin', corsOrigin);
    }
    headers.set('Access-Control-Allow-Credentials', 'true');
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, Cookie');

    // CORS preflight
    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }
  }

  // บังคับ HTTPS บนเซิร์ฟเวอร์จริง (localhost / preview ไม่บังคับ)
  if (config.forceHttps && method === 'GET') {
    const isSecure =
      request.headers.get('x-forwarded-proto')?.split(',')[0].trim() === 'https';
    if (!isSecure) {
      const rawHost = request.headers.get('host') || '';
      if (/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) {
        const targetUrl = `https://${rawHost}${url.pathname}${url.search}`;
        return new Response('Redirecting to HTTPS', {
          status: 301,
          headers: {
            Location: targetUrl,
            'Cache-Control': 'no-store',
          },
        });
      }
    }
  }

  return new Response(response.body, { status: response.status, headers });
}
