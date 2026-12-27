import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createApiHandler } from './api.js';
import { loadConfig } from './config.js';
import { initDatabase } from './db.js';
import { serveStaticRequest, isBlocked, setSecurityHeaders } from './static.js';
import { createSecurityLogger } from './logger.js';
import { isSecureRequest } from './auth.js';

export function createAppServer(overrides = {}) {
  // ตัวแปรสภาพแวดล้อมอ่านจาก .env ก่อน แล้วค่อย override ตามลำดับความสำคัญ
  const config = loadConfig(overrides);
  const db = initDatabase(config);
  const handleApi = createApiHandler(db, config);
  const securityLog = createSecurityLogger(config.securityLogPath);

  // ส่ง header ด้านความปลอดภัยกับการตอบทุกครั้ง
  function applySecurityHeaders(res) {
    setSecurityHeaders(res, { isProd: config.isProd });
  }

  const server = http.createServer(async (req, res) => {
    applySecurityHeaders(res);

    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || '/', 'http://localhost');
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    const pathname = parsedUrl.pathname;
    const method = (req.method || 'GET').toUpperCase();

    // ----- ข้อ 4: บังคับ HTTPS บนเซิร์ฟเวอร์จริง (localhost ไม่ถูกบังคับ) -----
    if (config.forceHttps && !isSecureRequest(req, config.isProd, config.trustProxy)) {
      // Host ต้องเป็นชื่อโดเมนปกติเท่านั้น กันการ redirect ไปโดเมนอื่นจาก Host header ที่ปลอมมา
      const rawHost = String(req.headers.host || '');
      if (!/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }
      const targetUrl = `https://${rawHost}${parsedUrl.pathname}${parsedUrl.search}`;
      res.writeHead(301, {
        Location: targetUrl,
        'Cache-Control': 'no-store',
      });
      res.end('Redirecting to HTTPS');
      return;
    }

    // ----- API -----
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, pathname, method);
      return;
    }

    // ----- หน้าแอดมิน (กated โดยเซสชัน) -----
    if (pathname === '/admin' || pathname === '/admin/') {
      const adminCount = db.prepare('SELECT COUNT(*) AS count FROM admins').get().count;
      const { getSessionAdmin } = await import('./auth.js');
      const sessionAdmin = getSessionAdmin(db, req.headers.cookie, config.sessionCookieName);

      if (adminCount === 0) {
        // ยังไม่มีบัญชีแอดมิน อนุญาตให้เข้าหน้าตั้งค่าครั้งแรกได้ (ไม่ต้องล็อกอิน)
        return serveAdminHtml(req, res, config);
      }
      if (sessionAdmin) {
        return serveAdminHtml(req, res, config);
      }
      // ไม่ล็อกอินและมีบัญชีแล้ว: ไม่ส่งหน้าแอดมิน ตอบ 401 (บันทึกเหตุการณ์ไว้ด้วย)
      securityLog('admin_denied', { ip: req.socket?.remoteAddress || 'unknown', method, path: pathname, status: 401, reason: 'เข้าหน้าแอดมินโดยไม่มีเซสชัน' });
      res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('กรุณาเข้าสู่ระบบก่อนเข้าถึงหน้าแอดมิน');
      return;
    }

    if (pathname === '/admin/login') {
      // หน้าเข้าสู่ระบบสาธารณะ (เป็นฟอร์มเข้าสู่ระบบเท่านั้น ไม่มีข้อมูลแอดมินใน HTML)
      return serveAdminHtml(req, res, config);
    }

    // ----- Asset ของหน้าแอดมิน (ไคลเอนต์ ไม่มีรหัสลับ) -----
    if (pathname === '/admin/admin.js' || pathname === '/admin/admin.css') {
      const target = path.join(config.rootDir, 'server', 'views', 'admin', pathname.slice('/admin/'.length));
      if (isBlocked(pathname)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      fsStatAndSend(res, target);
      return;
    }

    // ----- Static assets หน้าบ้าน -----
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    serveStaticRequest(req, res, pathname, config);
  });

  server.on('close', () => {
    try {
      db.close();
    } catch {
      // ignore
    }
  });

  return { server, db, config };
}

function serveAdminHtml(req, res, config) {
  const target = path.join(config.rootDir, 'server', 'views', 'admin', 'index.html');
  fsStatAndSend(res, target);
}

function fsStatAndSend(res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const isMain = process.argv[1] && new URL(`file://${process.argv[1]}`).href === import.meta.url;
if (isMain) {
  const { server, config } = createAppServer();
  server.listen(config.port, config.host, () => {
    const displayHost = config.host === '0.0.0.0' ? 'localhost' : config.host;
    const scheme = config.forceHttps ? 'https' : 'http';
    console.log(`Minimal Biolink server running at ${scheme}://${displayHost}:${config.port}`);
    console.log(`Admin panel available at     ${scheme}://${displayHost}:${config.port}/admin`);
    console.log(`SQLite database:             ${config.dbPath}`);
    if (config.isProd && config.forceHttps) {
      console.log('HTTPS redirect + HSTS:       enabled');
    }
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
