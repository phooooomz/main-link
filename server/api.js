import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  createRateLimiter,
  createSession,
  deleteSession,
  getSessionAdmin,
  hashPassword,
  isSecureRequest,
  serializeCookie,
  verifyPassword,
  burnPasswordCheck,
} from './auth.js';
import { getDashboardStats, getPublicData, todayKey } from './db.js';
import {
  detectImageType,
  normalizeUrl,
  validateHighlightInput,
  validateLinkInput,
  validateMessageInput,
  validateOrderIds,
  validatePassword,
  validateProfileInput,
  validateSocialInput,
  validateUsername,
} from './validation.js';
import { createSecurityLogger } from './logger.js';

function sendJson(res, status, payload, { corsOrigin } = {}) {
  const body = JSON.stringify(payload);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (corsOrigin) headers['Access-Control-Allow-Origin'] = corsOrigin;
  res.writeHead(status, headers);
  res.end(body);
}

function errorJson(res, status, message, { corsOrigin } = {}) {
  sendJson(res, status, { error: message }, { corsOrigin });
}

function getClientIp(req, trustProxy = false) {
  if (trustProxy) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

function requestOrigin(req) {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin) return origin;
  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

function originAllowed(origin, allowedOrigins, req, config) {
  if (!origin) return false;
  if (allowedOrigins.length > 0) {
    try {
      return allowedOrigins.includes(new URL(origin).origin);
    } catch {
      return false;
    }
  }
  // fallback ถ้ายังไม่ได้กำหนด ALLOWED_ORIGINS: ยอมรับเฉพาะ same-origin ตาม host ของคำขอ
  const proto = isSecureRequest(req, config.isProd, config.trustProxy) ? 'https:' : 'http:';
  const host = req.headers.host || '';
  return origin === `${proto}//${host}`;
}

function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let failed = false;
    req.on('data', (chunk) => {
      if (failed) return;
      total += chunk.length;
      if (total > maxBytes) {
        failed = true;
        reject(Object.assign(new Error('ขนาดข้อมูลเกินกำหนด'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!failed) resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => {
      if (!failed) reject(err);
    });
  });
}

async function readJsonBody(req, maxBytes) {
  const raw = await readRawBody(req, maxBytes);
  if (raw.length === 0) return {};
  try {
    const parsed = JSON.parse(raw.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected JSON object');
    }
    return parsed;
  } catch {
    throw Object.assign(new Error('รูปแบบ JSON ไม่ถูกต้อง'), { status: 400 });
  }
}

// เก็บเฉพาะ path (ไม่เก็บ query string เพราะอาจมีข้อมูลที่ไม่ควรลง log)
function pathOnly(url) {
  return String(url || '').split('?')[0].slice(0, 160);
}

function parsePositiveId(raw) {
  if (!/^\d+$/.test(String(raw))) return null;
  const n = Number.parseInt(String(raw), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function recordEvent(db, eventType, targetId = null) {
  db.prepare(
    'INSERT INTO analytics_events (event_type, target_id, day, created_at) VALUES (?, ?, ?, ?)'
  ).run(eventType, targetId, todayKey(), Date.now());
}

// ตารางที่นับการคลิก (ชื่อตารางมาจาก allowlist นี้เท่านั้น ไม่รับจากผู้ใช้โดยตรง)
const CLICK_TARGETS = {
  link: { table: 'links', event: 'link_click' },
  social: { table: 'socials', event: 'social_click' },
  highlight: { table: 'highlights', event: 'highlight_click' },
};

export function createApiHandler(db, config) {
  const log = createSecurityLogger(config.securityLogPath);
  // ล็อกอินผิด: ต่อบัญชี (ชื่อผู้ใช้/อีเมล) 5 ครั้งใน 15 นาที และต่อ IP 20 ครั้งใน 15 นาที
  const loginLimiterByUser = createRateLimiter({ maxAttempts: 5, windowMs: 15 * 60 * 1000 });
  const loginLimiterByIp = createRateLimiter({ maxAttempts: 20, windowMs: 15 * 60 * 1000 });
  const messageLimiter = createRateLimiter({ maxAttempts: 6, windowMs: 10 * 60 * 1000 });

  function requireAdmin(req, res) {
    const admin = getSessionAdmin(db, req.headers.cookie, config.sessionCookieName);
    if (!admin) {
      log('admin_denied', { ip: getClientIp(req, config.trustProxy), path: pathOnly(req.url), status: 401, reason: 'ไม่มีเซสชันหรือเซสชันหมดอายุ' });
      errorJson(res, 401, 'กรุณาเข้าสู่ระบบก่อน');
      return null;
    }
    return admin;
  }

  function handleReorder(table, ids, res, req) {
    const check = validateOrderIds(ids);
    if (!check.ok) {
      errorJson(res, 400, check.error);
      return;
    }
    const stmt = db.prepare(`UPDATE ${table} SET sort_order = ? WHERE id = ?`);
    db.exec('BEGIN');
    try {
      check.value.forEach((id, idx) => stmt.run(idx, id));
      db.exec('COMMIT');
      log('reorder', { user: req.sessionAdmin?.username, path: req.url, status: 200 });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    sendJson(res, 200, { ok: true });
  }

  return async function handleApi(req, res, pathname, method) {
    const ip = getClientIp(req, config.trustProxy);
    let corsOrigin = null;
    const origin = requestOrigin(req);
    if (origin && originAllowed(origin, config.allowedOrigins, req, config)) {
      corsOrigin = origin;
    }

    // คำขอ GET ต้องไม่เปลี่ยนแปลงข้อมูล (บังคับในตัว handler ด้านล่าง)
    try {
      // ===== คำขอก่อนตรวจสิทธิ์ (public) =====

      if (pathname === '/api/public/biolink' && method === 'GET') {
        sendJson(res, 200, getPublicData(db), { corsOrigin });
        return true;
      }

      if (pathname === '/api/public/track' && method === 'POST') {
        const body = await readJsonBody(req, 4096);
        if (body.event === 'page_view') {
          recordEvent(db, 'page_view', null);
          sendJson(res, 200, { ok: true }, { corsOrigin });
          return true;
        }
        errorJson(res, 400, 'Unknown event', { corsOrigin });
        return true;
      }

      if (pathname === '/api/public/click' && method === 'POST') {
        const body = await readJsonBody(req, 1024);
        const target = CLICK_TARGETS[body.type];
        const id = parsePositiveId(body.id);
        if (!target || !id) {
          errorJson(res, 400, 'ข้อมูลการคลิกไม่ถูกต้อง', { corsOrigin });
          return true;
        }
        const row = db.prepare(`SELECT id FROM ${target.table} WHERE id = ? AND is_active = 1`).get(id);
        if (!row) {
          errorJson(res, 404, 'ไม่พบรายการนี้', { corsOrigin });
          return true;
        }
        db.prepare(`UPDATE ${target.table} SET clicks = clicks + 1 WHERE id = ?`).run(id);
        recordEvent(db, target.event, id);
        sendJson(res, 200, { ok: true }, { corsOrigin });
        return true;
      }

      if (pathname === '/api/public/messages' && method === 'POST') {
        const rate = messageLimiter.check(ip);
        if (!rate.allowed) {
          log('rate_limit', { ip, path: pathname, status: 429, reason: 'ส่งข้อความถี่เกินไป' });
          errorJson(res, 429, `ส่งข้อความถี่เกินไป กรุณารอ ${rate.retryAfterSec} วินาที`, { corsOrigin });
          return true;
        }
        const body = await readJsonBody(req, 16384);
        if (typeof body.website === 'string' && body.website.trim() !== '') {
          messageLimiter.hit(ip);
          sendJson(res, 201, { ok: true }, { corsOrigin });
          return true;
        }
        const check = validateMessageInput(body);
        if (!check.ok) {
          errorJson(res, 400, check.error, { corsOrigin });
          return true;
        }
        messageLimiter.hit(ip);
        const info = db
          .prepare(
            'INSERT INTO messages (sender_name, sender_contact, body, is_read, created_at) VALUES (?, ?, ?, 0, ?)'
          )
          .run(check.data.sender_name, check.data.sender_contact, check.data.body, Date.now());
        log('message_received', { ip, path: pathname, status: 201 });
        sendJson(res, 201, { ok: true, id: Number(info.lastInsertRowid) }, { corsOrigin });
        return true;
      }

      // ===== Auth API (ต้องกัน CSRF เพราะตั้ง/ใช้คุกกี้เซสชัน) =====

      if (pathname === '/api/admin/auth/status' && method === 'GET') {
        const adminCount = db.prepare('SELECT COUNT(*) AS count FROM admins').get().count;
        const sessionAdmin = getSessionAdmin(db, req.headers.cookie, config.sessionCookieName);
        sendJson(res, 200, {
          setupRequired: adminCount === 0,
          authenticated: Boolean(sessionAdmin),
          username: sessionAdmin?.username || null,
        }, { corsOrigin });
        return true;
      }

      if (pathname === '/api/admin/auth/setup' && method === 'POST') {
        // CSRF
        if (!originAllowed(origin, config.allowedOrigins, req, config)) {
          log('csrf_reject', { ip, path: pathname, status: 403, reason: 'ไม่มี Origin/Referer ที่อนุญาต' });
          errorJson(res, 403, 'คำขอนี้ไม่ได้รับอนุญาต (CSRF)', { corsOrigin });
          return true;
        }
        const adminCount = db.prepare('SELECT COUNT(*) AS count FROM admins').get().count;
        if (adminCount > 0) {
          log('setup_reject', { ip, path: pathname, status: 409, reason: 'มีบัญชีแอดมินแล้ว' });
          errorJson(res, 409, 'ระบบถูกตั้งค่าบัญชีแอดมินเรียบร้อยแล้ว', { corsOrigin });
          return true;
        }
        const body = await readJsonBody(req, 8192);
        const u = validateUsername(body.username);
        if (!u.ok) {
          log('setup_fail', { ip, path: pathname, status: 400, reason: u.error });
          errorJson(res, 400, u.error, { corsOrigin });
          return true;
        }
        const p = validatePassword(body.password);
        if (!p.ok) {
          log('setup_fail', { ip, path: pathname, status: 400, reason: p.error });
          errorJson(res, 400, p.error, { corsOrigin });
          return true;
        }
        const now = Date.now();
        const result = db
          .prepare(
            'INSERT INTO admins (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)'
          )
          .run(u.value, hashPassword(p.value), now, now);
        const adminId = Number(result.lastInsertRowid);
        const session = createSession(db, adminId, config.sessionTtlMs);
        res.setHeader(
          'Set-Cookie',
          serializeCookie(config.sessionCookieName, session.token, {
            maxAgeSeconds: config.sessionTtlMs / 1000,
            secure: config.isProd && isSecureRequest(req, config.isProd, config.trustProxy),
          })
        );
        log('setup_success', { user: u.value, ip, path: pathname, status: 201 });
        sendJson(res, 201, { ok: true, username: u.value }, { corsOrigin });
        return true;
      }

      if (pathname === '/api/admin/auth/login' && method === 'POST') {
        if (!originAllowed(origin, config.allowedOrigins, req, config)) {
          log('csrf_reject', { ip, path: pathname, status: 403, reason: 'ไม่มี Origin/Referer ที่อนุญาต' });
          errorJson(res, 403, 'คำขอนี้ไม่ได้รับอนุญาต (CSRF)', { corsOrigin });
          return true;
        }
        const body = await readJsonBody(req, 8192);
        const username = typeof body.username === 'string' ? body.username.trim().toLowerCase().slice(0, 64) : '';
        const password = typeof body.password === 'string' ? body.password : '';

        const ipRate = loginLimiterByIp.check(ip);
        const userRate = loginLimiterByUser.check(username || '(empty)');
        if (!ipRate.allowed || !userRate.allowed) {
          const retry = Math.max(ipRate.retryAfterSec, userRate.retryAfterSec);
          log('rate_limit', { user: username, ip, path: pathname, status: 429, reason: 'ลองเข้าสู่ระบบผิดเกินกำหนด' });
          errorJson(res, 429, `ลองเข้าสู่ระบบผิดหลายครั้ง กรุณารอ ${retry} วินาที`, { corsOrigin });
          return true;
        }

        // ตรวจว่ามีบัญชีหรือไม่ แต่ใช้เวลาเท่ากันทั้งมีและไม่มี (กัน enumeration)
        const admin = db.prepare('SELECT id, username, password_hash FROM admins WHERE username = ?').get(username);
        burnPasswordCheck(password);

        if (!admin || !verifyPassword(password, admin.password_hash)) {
          loginLimiterByIp.hit(ip);
          loginLimiterByUser.hit(username || '(empty)');
          log('login_fail', { user: username || '(empty)', ip, path: pathname, status: 401, reason: 'รหัสผ่านไม่ถูกต้อง' });
          errorJson(res, 401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', { corsOrigin });
          return true;
        }

        loginLimiterByUser.reset(username || '(empty)');
        const session = createSession(db, admin.id, config.sessionTtlMs);
        res.setHeader(
          'Set-Cookie',
          serializeCookie(config.sessionCookieName, session.token, {
            maxAgeSeconds: config.sessionTtlMs / 1000,
            secure: config.isProd && isSecureRequest(req, config.isProd, config.trustProxy),
          })
        );
        log('login_success', { user: admin.username, ip, path: pathname, status: 200 });
        sendJson(res, 200, { ok: true, username: admin.username }, { corsOrigin });
        return true;
      }

      if (pathname === '/api/admin/auth/logout' && method === 'POST') {
        if (!originAllowed(origin, config.allowedOrigins, req, config)) {
          log('csrf_reject', { ip, path: pathname, status: 403, reason: 'ไม่มี Origin/Referer ที่อนุญาต' });
          errorJson(res, 403, 'คำขอนี้ไม่ได้รับอนุญาต (CSRF)', { corsOrigin });
          return true;
        }
        const sessionAdmin = getSessionAdmin(db, req.headers.cookie, config.sessionCookieName);
        if (sessionAdmin) {
          deleteSession(db, sessionAdmin.tokenHash);
          log('logout', { user: sessionAdmin.username, ip, path: pathname, status: 200 });
        }
        res.setHeader(
          'Set-Cookie',
          serializeCookie(config.sessionCookieName, '', {
            maxAgeSeconds: 0,
            secure: config.isProd && isSecureRequest(req, config.isProd, config.trustProxy),
          })
        );
        sendJson(res, 200, { ok: true }, { corsOrigin });
        return true;
      }

      // ===== Protected Admin API (ทุกตัวต้องล็อกอิน + กัน CSRF ถ้าเปลี่ยนข้อมูล) =====
      if (!pathname.startsWith('/api/admin/')) {
        sendJson(res, 404, { error: 'API route not found' }, { corsOrigin });
        return true;
      }

      const sessionAdmin = requireAdmin(req, res);
      if (!sessionAdmin) return true;
      req.sessionAdmin = sessionAdmin;

      const isStateChanging = method !== 'GET' && method !== 'HEAD';
      if (isStateChanging && !originAllowed(origin, config.allowedOrigins, req, config)) {
        log('csrf_reject', { user: sessionAdmin.username, ip, path: pathname, status: 403, reason: 'ไม่มี Origin/Referer ที่อนุญาต' });
        errorJson(res, 403, 'คำขอนี้ไม่ได้รับอนุญาต (CSRF)', { corsOrigin });
        return true;
      }

      if (pathname === '/api/admin/auth/password' && method === 'POST') {
        const body = await readJsonBody(req, 8192);
        const current = typeof body.current_password === 'string' ? body.current_password : '';
        const nextPass = validatePassword(body.new_password);
        if (!nextPass.ok) {
          log('password_change_fail', { user: sessionAdmin.username, ip, path: pathname, status: 400, reason: nextPass.error });
          errorJson(res, 400, nextPass.error, { corsOrigin });
          return true;
        }
        const adminRow = db.prepare('SELECT id, password_hash FROM admins WHERE id = ?').get(sessionAdmin.adminId);
        if (!adminRow || !verifyPassword(current, adminRow.password_hash)) {
          log('password_change_fail', { user: sessionAdmin.username, ip, path: pathname, status: 400, reason: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' });
          errorJson(res, 400, 'รหัสผ่านปัจจุบันไม่ถูกต้อง', { corsOrigin });
          return true;
        }
        db.prepare('UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?').run(
          hashPassword(nextPass.value),
          Date.now(),
          adminRow.id
        );
        db.prepare('DELETE FROM sessions WHERE admin_id = ? AND token_hash != ?').run(
          adminRow.id,
          sessionAdmin.tokenHash
        );
        log('password_change_success', { user: sessionAdmin.username, ip, path: pathname, status: 200 });
        sendJson(res, 200, { ok: true }, { corsOrigin });
        return true;
      }

      if (pathname === '/api/admin/dashboard' && method === 'GET') {
        log('admin_dashboard', { user: sessionAdmin.username, ip, path: pathname, status: 200 });
        sendJson(res, 200, getDashboardStats(db), { corsOrigin });
        return true;
      }

      if (pathname === '/api/admin/data' && method === 'GET') {
        const profile = db.prepare('SELECT * FROM profile WHERE id = 1').get();
        const links = db.prepare('SELECT * FROM links ORDER BY sort_order ASC, id ASC').all();
        const socials = db.prepare('SELECT * FROM socials ORDER BY sort_order ASC, id ASC').all();
        const highlights = db.prepare('SELECT * FROM highlights ORDER BY sort_order ASC, id ASC').all();
        const messages = db.prepare('SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 200').all();
        log('admin_export_data', { user: sessionAdmin.username, ip, path: pathname, status: 200 });
        sendJson(res, 200, { profile, links, socials, highlights, messages }, { corsOrigin });
        return true;
      }

      // Profile
      if (pathname === '/api/admin/profile' && method === 'PUT') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const check = validateProfileInput(body);
        if (!check.ok) {
          log('profile_update_fail', { user: sessionAdmin.username, ip, path: pathname, status: 400, reason: check.error });
          errorJson(res, 400, check.error, { corsOrigin });
          return true;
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
        ).run(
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
        );
        const profile = db.prepare('SELECT * FROM profile WHERE id = 1').get();
        log('profile_update_success', { user: sessionAdmin.username, ip, path: pathname, status: 200 });
        sendJson(res, 200, { ok: true, profile }, { corsOrigin });
        return true;
      }

      // Links CRUD + Reorder
      if (pathname === '/api/admin/links' && method === 'POST') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const check = validateLinkInput(body);
        if (!check.ok) {
          log('link_create_fail', { user: sessionAdmin.username, ip, path: pathname, status: 400, reason: check.error });
          errorJson(res, 400, check.error, { corsOrigin });
          return true;
        }
        const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM links').get().m;
        const d = check.data;
        const info = db
          .prepare(
            `INSERT INTO links (title, subtitle, url, icon, category, is_featured, is_active, sort_order, clicks, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
          )
          .run(d.title, d.subtitle, d.url, d.icon, d.category, d.is_featured, d.is_active, maxOrder + 1, Date.now());
        const item = db.prepare('SELECT * FROM links WHERE id = ?').get(Number(info.lastInsertRowid));
        log('link_create_success', { user: sessionAdmin.username, ip, path: pathname, status: 201, userId: item.id });
        sendJson(res, 201, { ok: true, item }, { corsOrigin });
        return true;
      }

      if (pathname === '/api/admin/links/reorder' && method === 'POST') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        handleReorder('links', body.ids, res, req);
        return true;
      }

      const linkIdMatch = pathname.match(/^\/api\/admin\/links\/(\d+)$/);
      if (linkIdMatch) {
        const id = parsePositiveId(linkIdMatch[1]);
        if (!id) {
          errorJson(res, 400, 'รหัสลิงก์ไม่ถูกต้อง', { corsOrigin });
          return true;
        }
        if (method === 'PUT') {
          const exists = db.prepare('SELECT id FROM links WHERE id = ?').get(id);
          if (!exists) {
            errorJson(res, 404, 'ไม่พบลิงก์นี้', { corsOrigin });
            return true;
          }
          const body = await readJsonBody(req, config.maxJsonBytes);
          const check = validateLinkInput(body);
          if (!check.ok) {
            errorJson(res, 400, check.error, { corsOrigin });
            return true;
          }
          const d = check.data;
          db.prepare(
            `UPDATE links SET title = ?, subtitle = ?, url = ?, icon = ?, category = ?, is_featured = ?, is_active = ?
             WHERE id = ?`
          ).run(d.title, d.subtitle, d.url, d.icon, d.category, d.is_featured, d.is_active, id);
          const item = db.prepare('SELECT * FROM links WHERE id = ?').get(id);
          log('link_update_success', { user: sessionAdmin.username, ip, path: pathname, status: 200, userId: id });
          sendJson(res, 200, { ok: true, item }, { corsOrigin });
          return true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM links WHERE id = ?').run(id);
          log('link_delete_success', { user: sessionAdmin.username, ip, path: pathname, status: 200, userId: id });
          sendJson(res, 200, { ok: true }, { corsOrigin });
          return true;
        }
      }

      // Socials CRUD + Reorder
      if (pathname === '/api/admin/socials' && method === 'POST') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const check = validateSocialInput(body);
        if (!check.ok) {
          errorJson(res, 400, check.error, { corsOrigin });
          return true;
        }
        const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM socials').get().m;
        const d = check.data;
        const info = db
          .prepare(
            'INSERT INTO socials (platform, label, url, is_active, sort_order, clicks) VALUES (?, ?, ?, ?, ?, 0)'
          )
          .run(d.platform, d.label, d.url, d.is_active, maxOrder + 1);
        const item = db.prepare('SELECT * FROM socials WHERE id = ?').get(Number(info.lastInsertRowid));
        log('social_create_success', { user: sessionAdmin.username, ip, path: pathname, status: 201, userId: item.id });
        sendJson(res, 201, { ok: true, item }, { corsOrigin });
        return true;
      }

      if (pathname === '/api/admin/socials/reorder' && method === 'POST') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        handleReorder('socials', body.ids, res, req);
        return true;
      }

      const socialIdMatch = pathname.match(/^\/api\/admin\/socials\/(\d+)$/);
      if (socialIdMatch) {
        const id = parsePositiveId(socialIdMatch[1]);
        if (!id) {
          errorJson(res, 400, 'รหัสโซเชียลไม่ถูกต้อง', { corsOrigin });
          return true;
        }
        if (method === 'PUT') {
          const exists = db.prepare('SELECT id FROM socials WHERE id = ?').get(id);
          if (!exists) {
            errorJson(res, 404, 'ไม่พบรายการโซเชียลนี้', { corsOrigin });
            return true;
          }
          const body = await readJsonBody(req, config.maxJsonBytes);
          const check = validateSocialInput(body);
          if (!check.ok) {
            errorJson(res, 400, check.error, { corsOrigin });
            return true;
          }
          const d = check.data;
          db.prepare('UPDATE socials SET platform = ?, label = ?, url = ?, is_active = ? WHERE id = ?').run(
            d.platform,
            d.label,
            d.url,
            d.is_active,
            id
          );
          const item = db.prepare('SELECT * FROM socials WHERE id = ?').get(id);
          log('social_update_success', { user: sessionAdmin.username, ip, path: pathname, status: 200, userId: id });
          sendJson(res, 200, { ok: true, item }, { corsOrigin });
          return true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM socials WHERE id = ?').run(id);
          log('social_delete_success', { user: sessionAdmin.username, ip, path: pathname, status: 200, userId: id });
          sendJson(res, 200, { ok: true }, { corsOrigin });
          return true;
        }
      }

      // Highlights CRUD + Reorder
      if (pathname === '/api/admin/highlights' && method === 'POST') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        const check = validateHighlightInput(body);
        if (!check.ok) {
          errorJson(res, 400, check.error, { corsOrigin });
          return true;
        }
        const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM highlights').get().m;
        const d = check.data;
        const info = db
          .prepare(
            `INSERT INTO highlights (title, tag, summary, image_url, url, is_active, sort_order, clicks, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
          )
          .run(d.title, d.tag, d.summary, d.image_url, d.url, d.is_active, maxOrder + 1, Date.now());
        const item = db.prepare('SELECT * FROM highlights WHERE id = ?').get(Number(info.lastInsertRowid));
        log('highlight_create_success', { user: sessionAdmin.username, ip, path: pathname, status: 201, userId: item.id });
        sendJson(res, 201, { ok: true, item }, { corsOrigin });
        return true;
      }

      if (pathname === '/api/admin/highlights/reorder' && method === 'POST') {
        const body = await readJsonBody(req, config.maxJsonBytes);
        handleReorder('highlights', body.ids, res, req);
        return true;
      }

      const highlightIdMatch = pathname.match(/^\/api\/admin\/highlights\/(\d+)$/);
      if (highlightIdMatch) {
        const id = parsePositiveId(highlightIdMatch[1]);
        if (!id) {
          errorJson(res, 400, 'รหัสไฮไลต์ไม่ถูกต้อง', { corsOrigin });
          return true;
        }
        if (method === 'PUT') {
          const exists = db.prepare('SELECT id FROM highlights WHERE id = ?').get(id);
          if (!exists) {
            errorJson(res, 404, 'ไม่พบไฮไลต์นี้', { corsOrigin });
            return true;
          }
          const body = await readJsonBody(req, config.maxJsonBytes);
          const check = validateHighlightInput(body);
          if (!check.ok) {
            errorJson(res, 400, check.error, { corsOrigin });
            return true;
          }
          const d = check.data;
          db.prepare(
            'UPDATE highlights SET title = ?, tag = ?, summary = ?, image_url = ?, url = ?, is_active = ? WHERE id = ?'
          ).run(d.title, d.tag, d.summary, d.image_url, d.url, d.is_active, id);
          const item = db.prepare('SELECT * FROM highlights WHERE id = ?').get(id);
          log('highlight_update_success', { user: sessionAdmin.username, ip, path: pathname, status: 200, userId: id });
          sendJson(res, 200, { ok: true, item }, { corsOrigin });
          return true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM highlights WHERE id = ?').run(id);
          log('highlight_delete_success', { user: sessionAdmin.username, ip, path: pathname, status: 200, userId: id });
          sendJson(res, 200, { ok: true }, { corsOrigin });
          return true;
        }
      }

      // Messages Inbox
      if (pathname === '/api/admin/messages' && method === 'GET') {
        const messages = db.prepare('SELECT * FROM messages ORDER BY created_at DESC, id DESC LIMIT 200').all();
        log('admin_inbox', { user: sessionAdmin.username, ip, path: pathname, status: 200 });
        sendJson(res, 200, { messages }, { corsOrigin });
        return true;
      }

      const msgIdMatch = pathname.match(/^\/api\/admin\/messages\/(\d+)$/);
      if (msgIdMatch) {
        const id = parsePositiveId(msgIdMatch[1]);
        if (!id) {
          errorJson(res, 400, 'รหัสข้อความไม่ถูกต้อง', { corsOrigin });
          return true;
        }
        if (method === 'PATCH') {
          const body = await readJsonBody(req, 4096);
          const isRead = body.is_read ? 1 : 0;
          db.prepare('UPDATE messages SET is_read = ? WHERE id = ?').run(isRead, id);
          log('message_mark', { user: sessionAdmin.username, ip, path: pathname, status: 200, userId: id });
          sendJson(res, 200, { ok: true }, { corsOrigin });
          return true;
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM messages WHERE id = ?').run(id);
          log('message_delete', { user: sessionAdmin.username, ip, path: pathname, status: 200, userId: id });
          sendJson(res, 200, { ok: true }, { corsOrigin });
          return true;
        }
      }

      // Image Upload (binary body with magic-byte verification)
      if (pathname === '/api/admin/upload' && method === 'POST') {
        const raw = await readRawBody(req, config.maxUploadBytes);
        if (raw.length === 0) {
          errorJson(res, 400, 'ไม่พบไฟล์รูปภาพ', { corsOrigin });
          return true;
        }
        const detected = detectImageType(raw);
        if (!detected) {
          log('upload_reject', { user: sessionAdmin.username, ip, path: pathname, status: 400, reason: 'ไฟล์ไม่ใช่รูปภาพจริง' });
          errorJson(res, 400, 'รองรับเฉพาะไฟล์รูปภาพ PNG, JPEG, WebP หรือ GIF ที่ถูกต้อง', { corsOrigin });
          return true;
        }
        fs.mkdirSync(config.uploadsDir, { recursive: true });
        const filename = `${crypto.randomUUID()}${detected.ext}`;
        const dest = path.join(config.uploadsDir, filename);
        fs.writeFileSync(dest, raw);
        log('upload_success', { user: sessionAdmin.username, ip, path: pathname, status: 201 });
        sendJson(res, 201, { ok: true, url: `/uploads/${filename}`, mime: detected.mime }, { corsOrigin });
        return true;
      }

      // Backup Export
      if (pathname === '/api/admin/export' && method === 'GET') {
        const payload = {
          exportedAt: new Date().toISOString(),
          profile: db.prepare('SELECT * FROM profile WHERE id = 1').get(),
          links: db.prepare('SELECT * FROM links ORDER BY sort_order ASC, id ASC').all(),
          socials: db.prepare('SELECT * FROM socials ORDER BY sort_order ASC, id ASC').all(),
          highlights: db.prepare('SELECT * FROM highlights ORDER BY sort_order ASC, id ASC').all(),
          messages: db.prepare('SELECT * FROM messages ORDER BY created_at DESC, id DESC').all(),
          stats: getDashboardStats(db),
        };
        log('admin_export', { user: sessionAdmin.username, ip, path: pathname, status: 200 });
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="biolink-backup-${todayKey()}.json"`,
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(payload, null, 2));
        return true;
      }

      sendJson(res, 404, { error: 'API route not found' }, { corsOrigin });
      return true;
    } catch (err) {
      const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
      if (status >= 500) {
        log('server_error', { ip, path: pathname, status, reason: String(err?.message || err) });
        console.error('[API Error]', method, pathname, err);
      } else {
        log('client_error', { user: req.sessionAdmin?.username, ip, path: pathname, status, reason: err?.message });
      }
      // ตอบข้อความกลางๆ ไม่เผย stack trace / path จริง / คำสั่ง SQL
      errorJson(res, status, status >= 500 ? 'เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์' : err.message, { corsOrigin });
      return true;
    }
  };
}
