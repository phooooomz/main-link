// ทดสอบความปลอดภัยแบบยิงจริงกับเซิร์ฟเวอร์ (ฐานข้อมูลชั่วคราว ไม่แตะ data/biolink.db ของจริง)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createAppServer } from '../server/index.js';

const PASSWORD = 'StrongPassword#2026';

async function startServer({ nodeEnv = 'development', forceHttps, trustProxy } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'biolink-sec-'));
  const { server, db } = createAppServer({
    dataDir: tmpDir,
    dbPath: path.join(tmpDir, 'test.db'),
    uploadsDir: path.join(tmpDir, 'uploads'),
    securityLogPath: path.join(tmpDir, 'security.log'),
    port: 0,
    host: '127.0.0.1',
    nodeEnv,
    forceHttps,
    trustProxy,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    db,
    tmpDir,
    async close() {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

// คำขอแบบเบราว์เซอร์โดเมนเดียวกัน (ส่ง Origin ของตัวเองเสมอ เว้นแต่ระบุ origin เอง)
function req(app, p, { method = 'GET', cookie, body, origin, headers = {}, raw } = {}) {
  const h = { ...headers };
  if (origin !== null) h.Origin = origin ?? app.base;
  if (cookie) h.Cookie = cookie;
  let payload;
  if (raw !== undefined) payload = raw;
  else if (body !== undefined) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  return fetch(app.base + p, { method, headers: h, body: payload, redirect: 'manual' });
}

async function setupAdmin(app) {
  const res = await req(app, '/api/admin/auth/setup', { method: 'POST', body: { username: 'owner', password: PASSWORD } });
  assert.equal(res.status, 201);
  return res.headers.get('set-cookie').split(';')[0];
}

test('ข้อ 1: ล็อกอินผิดได้ข้อความเดียวกัน และหน้าแอดมิน/API ต้องเช็กที่หลังบ้าน', async () => {
  const app = await startServer();
  try {
    const cookie = await setupAdmin(app);
    const wrongUser = await (await req(app, '/api/admin/auth/login', { method: 'POST', body: { username: 'nobody', password: PASSWORD } })).json();
    const wrongPass = await (await req(app, '/api/admin/auth/login', { method: 'POST', body: { username: 'owner', password: 'WrongPassword#1' } })).json();
    assert.equal(wrongUser.error, wrongPass.error);

    assert.equal((await req(app, '/api/admin/data')).status, 401);
    assert.equal((await req(app, '/admin')).status, 401);

    await req(app, '/api/admin/auth/logout', { method: 'POST', cookie });
    assert.equal((await req(app, '/api/admin/data', { cookie })).status, 401, 'session ต้องใช้ไม่ได้หลังล็อกเอาต์');
  } finally {
    await app.close();
  }
});

test('ข้อ 12: จำกัดการลองรหัสผิด ต่อบัญชี 5 ครั้ง และแม้รหัสถูกก็ต้องได้ 429 ระหว่างถูกล็อก', async () => {
  const app = await startServer();
  try {
    await setupAdmin(app);
    for (let i = 0; i < 5; i++) {
      const r = await req(app, '/api/admin/auth/login', { method: 'POST', body: { username: 'owner', password: 'WrongPassword#1' } });
      assert.equal(r.status, 401);
    }
    const locked = await req(app, '/api/admin/auth/login', { method: 'POST', body: { username: 'owner', password: PASSWORD } });
    assert.equal(locked.status, 429);
  } finally {
    await app.close();
  }
});

test('ข้อ 12: จำกัดต่อ IP 20 ครั้ง (ใช้ชื่อผู้ใช้ต่างกันเพื่อไม่ให้ชนลิมิตต่อบัญชี)', async () => {
  const app = await startServer();
  try {
    await setupAdmin(app);
    for (let i = 0; i < 20; i++) {
      const r = await req(app, '/api/admin/auth/login', { method: 'POST', body: { username: `user${i}`, password: 'WrongPassword#1' } });
      assert.equal(r.status, 401);
    }
    const r = await req(app, '/api/admin/auth/login', { method: 'POST', body: { username: 'another', password: 'WrongPassword#1' } });
    assert.equal(r.status, 429);
  } finally {
    await app.close();
  }
});

test('ข้อ 16: คำขอที่เปลี่ยนข้อมูลทุกตัวต้องเช็ก Origin รวม PUT/DELETE ของ id', async () => {
  const app = await startServer();
  try {
    const cookie = await setupAdmin(app);
    const created = await req(app, '/api/admin/links', { method: 'POST', cookie, body: { title: 'A', url: 'https://example.org' } });
    const id = (await created.json()).item.id;

    const evilPut = await req(app, `/api/admin/links/${id}`, { method: 'PUT', cookie, origin: 'https://evil.example', body: { title: 'X', url: 'https://example.org' } });
    assert.equal(evilPut.status, 403);
    const noOriginDelete = await req(app, `/api/admin/links/${id}`, { method: 'DELETE', cookie, origin: null });
    assert.equal(noOriginDelete.status, 403);
    const stillThere = await (await req(app, '/api/admin/data', { cookie })).json();
    assert.equal(stillThere.links.some((l) => l.id === id && l.title === 'A'), true);
  } finally {
    await app.close();
  }
});

test('ข้อ 3/ข้อ 6: id ไม่มีอยู่ตอบ 404 และข้อมูลผิดรูปแบบตอบ 400', async () => {
  const app = await startServer();
  try {
    const cookie = await setupAdmin(app);
    assert.equal((await req(app, '/api/admin/links/999999', { method: 'PUT', cookie, body: { title: 'x', url: 'https://e.com' } })).status, 404);
    assert.equal((await req(app, '/api/admin/links', { method: 'POST', cookie, body: { title: 123, url: 'https://e.com' } })).status, 400);
    assert.equal((await req(app, '/api/admin/links/reorder', { method: 'POST', cookie, body: { ids: [-1, 2] } })).status, 400);
    assert.equal((await req(app, '/api/admin/links/-5', { method: 'DELETE', cookie })).status, 404);
    assert.equal((await req(app, '/api/public/messages', { method: 'POST', body: { sender_name: ['x'], sender_contact: 'a', body: 'hello' } })).status, 400);
    assert.equal((await req(app, '/api/public/track', { method: 'POST', body: { event: 'x' } })).status, 400);
    // ข้อความยาวเกินเพดานของ JSON ต้องถูกปฏิเสธ (เซิร์ฟเวอร์ตัดการเชื่อมต่อได้ ซึ่งก็คือการปฏิเสธ)
    try {
      const huge = await req(app, '/api/public/messages', { method: 'POST', body: { sender_name: 'a', sender_contact: 'a', body: 'x'.repeat(20000) } });
      assert.ok([400, 413].includes(huge.status));
    } catch (err) {
      assert.match(String(err.cause?.code || err.message), /ECONNRESET|UND_ERR_SOCKET|fetch failed|other side/i);
    }
  } finally {
    await app.close();
  }
});

test('ข้อ 19 (ไม่เกี่ยว) และ ข้อ 27: GET ไม่เปลี่ยนข้อมูล และนับการคลิกผ่าน POST', async () => {
  const app = await startServer();
  try {
    const cookie = await setupAdmin(app);
    await req(app, '/api/public/biolink');
    await req(app, '/api/public/biolink');
    let dash = await (await req(app, '/api/admin/dashboard', { cookie })).json();
    assert.equal(dash.totals.pageViews, 0, 'GET /api/public/biolink ต้องไม่บันทึก page_view');

    const linkId = (await (await req(app, '/api/admin/data', { cookie })).json()).links[0].id;
    assert.equal((await req(app, '/api/public/click', { method: 'POST', body: { type: 'nope', id: linkId } })).status, 400);
    assert.equal((await req(app, '/api/public/click', { method: 'POST', body: { type: 'link', id: 999999 } })).status, 404);
    assert.equal((await req(app, '/api/public/click', { method: 'POST', body: { type: 'link', id: linkId } })).status, 200);
    dash = await (await req(app, '/api/admin/dashboard', { cookie })).json();
    assert.equal(dash.totals.linkClicks, 1);
  } finally {
    await app.close();
  }
});

test('ข้อ 23: ไฟล์ลับและโฟลเดอร์ภายในเข้าถึงจากภายนอกไม่ได้', async () => {
  const app = await startServer();
  try {
    for (const p of ['/.env', '/.env.example', '/.git/config', '/data/biolink.db', '/server/api.js', '/scripts/reset-admin.js', '/package.json', '/docs/superpowers/plans/2026-12-27-minimal-biolink.md', '/tests/api.test.js', '/uploads/..%2Fbiolink.db']) {
      const r = await req(app, p);
      assert.ok([403, 404, 400].includes(r.status), `${p} ต้องไม่ถูกเปิด แต่ได้ ${r.status}`);
    }
  } finally {
    await app.close();
  }
});

test('ข้อ 14: header ความปลอดภัยอยู่ในทุกการตอบ (หน้า, API, 401)', async () => {
  const app = await startServer();
  try {
    for (const p of ['/', '/api/public/biolink', '/api/admin/data', '/admin']) {
      const r = await req(app, p, { origin: null });
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff', p);
      assert.ok(r.headers.get('content-security-policy')?.includes("script-src 'self'"), p);
      assert.ok(r.headers.get('referrer-policy'), p);
      assert.equal(r.headers.get('x-frame-options'), 'DENY', p);
      assert.equal(r.headers.get('access-control-allow-origin'), null, p);
    }
  } finally {
    await app.close();
  }
});

test('ข้อ 13: CORS ไม่ตอบ * และไม่สะท้อน origin แปลกปลอม', async () => {
  const app = await startServer();
  try {
    const r = await req(app, '/api/public/biolink', { origin: 'https://evil.example' });
    assert.equal(r.status, 200);
    assert.notEqual(r.headers.get('access-control-allow-origin'), '*');
    assert.notEqual(r.headers.get('access-control-allow-origin'), 'https://evil.example');
  } finally {
    await app.close();
  }
});

// fetch ไม่ให้ตั้ง Host header เอง จึงใช้ node:http
function rawGet(base, hostHeader) {
  const { port } = new URL(base);
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/', method: 'GET', headers: { Host: hostHeader } }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    r.on('error', reject);
    r.end();
  });
}

test('ข้อ 4 + 15: บนเซิร์ฟเวอร์จริงบังคับ HTTPS และมี HSTS (localhost ไม่ถูกบังคับ)', async () => {
  const prod = await startServer({ nodeEnv: 'production' });
  try {
    const r = await req(prod, '/api/public/biolink', { origin: null });
    assert.equal(r.status, 301, 'http ต้อง redirect ไป https');
    assert.match(r.headers.get('location'), /^https:\/\/127\.0\.0\.1:\d+\/api\/public\/biolink/);
    const badHost = await rawGet(prod.base, 'evil.example/..\\x');
    assert.equal(badHost, 400, 'Host ที่ผิดรูปแบบต้องไม่ถูกใช้ทำ redirect');
    const login = await req(prod, '/api/admin/auth/login', { method: 'POST', body: { username: 'a', password: 'b' } });
    assert.equal(login.status, 301, 'ล็อกอินผ่าน http บนเซิร์ฟเวอร์จริงต้องไม่ถูกประมวลผล');
  } finally {
    await prod.close();
  }

  const dev = await startServer({ nodeEnv: 'development' });
  try {
    const r = await req(dev, '/api/public/biolink', { origin: null });
    assert.equal(r.status, 200, 'localhost ต้องใช้งานได้ปกติ');
    assert.equal(r.headers.get('strict-transport-security'), null);
    const cookie = await setupAdmin(dev);
    assert.doesNotMatch(cookie, /Secure/i);
  } finally {
    await dev.close();
  }
});

test('ข้อ 15: คุกกี้ session เป็น HttpOnly และ SameSite=Lax', async () => {
  const app = await startServer();
  try {
    const res = await req(app, '/api/admin/auth/setup', { method: 'POST', body: { username: 'owner', password: PASSWORD } });
    const sc = res.headers.get('set-cookie');
    assert.match(sc, /HttpOnly/);
    assert.match(sc, /SameSite=Lax/);
    const token = sc.split(';')[0].split('=')[1];
    assert.ok(token.length >= 40, 'token ต้องยาวพอ');
  } finally {
    await app.close();
  }
});

test('ข้อ 20: ข้อความ error ไม่มี stack trace หรือ path', async () => {
  const app = await startServer();
  try {
    const cookie = await setupAdmin(app);
    const r = await req(app, '/api/admin/links', { method: 'POST', cookie, raw: '{bad json' , headers: { 'Content-Type': 'application/json' } });
    const text = await r.text();
    assert.equal(r.status, 400);
    assert.doesNotMatch(text, /\bat\s+\S+\s+\(|\/home\/|\\Users\\|node:internal|SQLITE/);
  } finally {
    await app.close();
  }
});

test('ข้อ 18: อัปโหลดรับเฉพาะรูปภาพจริง และตั้งชื่อใหม่ที่หลังบ้าน', async () => {
  const app = await startServer();
  try {
    const cookie = await setupAdmin(app);
    const fake = await req(app, '/api/admin/upload', { method: 'POST', cookie, raw: Buffer.from('<script>alert(1)</script>') });
    assert.equal(fake.status, 400);

    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
    const ok = await req(app, '/api/admin/upload', { method: 'POST', cookie, raw: png });
    assert.equal(ok.status, 201);
    const { url } = await ok.json();
    assert.match(url, /^\/uploads\/[0-9a-f-]+\.png$/);
    const served = await req(app, url);
    assert.equal(served.headers.get('content-type'), 'image/png');
    assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  } finally {
    await app.close();
  }
});

test('ข้อ 7: frontend ไม่ใช้ innerHTML กับข้อมูลจากผู้ใช้ (ยกเว้นไอคอนที่ฝังไว้ในโค้ด)', async () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const files = ['public/js/biolink.js', 'server/views/admin/admin.js'];
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    assert.doesNotMatch(src, /innerHTML|insertAdjacentHTML|document\.write|v-html|dangerouslySetInnerHTML/, f);
  }
  const icons = fs.readFileSync(path.join(root, 'public/js/icons.js'), 'utf8');
  assert.match(icons, /svg\.innerHTML = PATHS\[name\] \|\| PATHS\.link;/, 'ต้องเป็นค่าคงที่ในโค้ดเท่านั้น');
});
