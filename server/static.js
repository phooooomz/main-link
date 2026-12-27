import fs from 'node:fs';
import path from 'node:path';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

// เส้นทางที่ห้ามเผยเด็ดขาด (ไม่มีอยู่จริงจากมุมมองผู้ใช้ภายนอก)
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
  const ext = path.extname(lower);
  if (BLOCKED_EXTENSIONS.includes(ext)) return true;
  if (lower.includes('/uploads/..') || lower.includes('\\..\\') || lower.includes('%2e%2e')) return true;
  return false;
}

export function setSecurityHeaders(res, { isProd = false, csp = '' } = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const defaultCSP =
    "default-src 'self'; " +
    "img-src 'self' https: http: data:; " +
    "style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; " +
    "font-src 'self' https://fonts.gstatic.com data:; " +
    "script-src 'self'; " +
    "connect-src 'self'; " +
    "frame-ancestors 'none'; " +
    "base-uri 'self'; " +
    "form-action 'self'";
  res.setHeader('Content-Security-Policy', csp || defaultCSP);

  if (isProd) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function safeResolve(baseDir, requestSubPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(requestSubPath);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('\\')) return null;

  const normalized = path.posix.normalize('/' + decoded).replace(/^\/+/, '');
  const resolved = path.resolve(baseDir, normalized);
  const baseWithSep = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;

  if (resolved !== baseDir && !resolved.startsWith(baseWithSep)) {
    return null;
  }
  return resolved;
}

function sendFile(res, filePath, { cacheControl = 'no-cache', allowInlineImage = false } = {}) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext];
    if (!mime || (allowInlineImage && !mime.startsWith('image/'))) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Cache-Control': cacheControl,
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

export function serveStaticRequest(req, res, pathname, config) {
  // กันไฟล์ละเอียด / โฟลเดอร์ที่ไม่ตั้งใจให้เผย
  if (isBlocked(pathname)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return true;
  }

  // Route aliases หน้าบ้าน
  if (pathname === '/' || pathname === '/index.html') {
    setSecurityHeaders(res, { isProd: config.isProd });
    sendFile(res, path.join(config.publicDir, 'index.html'), { cacheControl: 'no-cache' });
    return true;
  }

  // หน้าแอดมิน: ส่งผ่านเส้นทางกated ใน index.js เท่านั้น ไม่อนวยให้ static serve โดยตรง
  if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return true;
  }

  // รูปที่อัปโหลด (ตั้งชื่อใหม่โดยหลังบ้านแล้ว เสิร์ฟเป็นรูปอย่างเดียว)
  if (pathname.startsWith('/uploads/')) {
    const rel = pathname.slice('/uploads/'.length);
    if (!/^[a-zA-Z0-9._-]+$/.test(rel) || rel.includes('..')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return true;
    }
    const target = safeResolve(config.uploadsDir, rel);
    if (!target) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return true;
    }
    setSecurityHeaders(res, { isProd: config.isProd });
    sendFile(res, target, { cacheControl: 'public, max-age=86400, immutable', allowInlineImage: true });
    return true;
  }

  // Assets อื่นๆ ภายใต้ publicDir เท่านั้น
  const target = safeResolve(config.publicDir, pathname.slice(1));
  if (!target) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return true;
  }

  setSecurityHeaders(res, { isProd: config.isProd });
  sendFile(res, target, { cacheControl: 'no-cache' });
  return true;
}

export { isBlocked };
