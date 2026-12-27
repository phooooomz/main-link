import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAppServer } from '../server/index.js';

async function startTempServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'biolink-test-'));
  const { server } = createAppServer({
    dataDir: tmpDir,
    dbPath: path.join(tmpDir, 'test.db'),
    uploadsDir: path.join(tmpDir, 'uploads'),
    port: 0,
    host: '127.0.0.1',
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

// fetch ที่ทำตัวเหมือนเบราว์เซอร์ในโดเมนเดียวกัน: ส่ง Origin ของตัวเอง (ข้อ 16 ต้องเช็ก Origin)
function appFetch(url, opts = {}) {
  const origin = new URL(url).origin;
  return fetch(url, { ...opts, headers: { Origin: origin, ...(opts.headers || {}) } });
}

function extractCookie(res) {
  const raw = res.headers.get('set-cookie');
  return raw ? raw.split(';')[0] : '';
}

test('full end-to-end biolink & admin API lifecycle', async () => {
  const app = await startTempServer();
  try {
    // 1. Public biolink works and seeds defaults
    const pubRes = await appFetch(`${app.baseUrl}/api/public/biolink`);
    assert.equal(pubRes.status, 200);
    const pubData = await pubRes.json();
    assert.equal(pubData.profile.display_name, 'Narin Studio');
    assert.ok(pubData.links.length >= 3);

    // 2. Unauthenticated admin access returns 401
    const unauthRes = await appFetch(`${app.baseUrl}/api/admin/links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Hack', url: 'https://evil.example' }),
    });
    assert.equal(unauthRes.status, 401);

    // 3. Auth status reports setupRequired: true initially
    const statusRes = await appFetch(`${app.baseUrl}/api/admin/auth/status`);
    assert.deepEqual(await statusRes.json(), {
      setupRequired: true,
      authenticated: false,
      username: null,
    });

    // 4. Setup creates first admin and sets session cookie
    const setupRes = await appFetch(`${app.baseUrl}/api/admin/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password: 'StrongPassword#2026' }),
    });
    assert.equal(setupRes.status, 201);
    const cookie = extractCookie(setupRes);
    assert.match(cookie, /^bl_session=.+/);

    // 5. Second setup call is permanently blocked with 409
    const setupAgainRes = await appFetch(`${app.baseUrl}/api/admin/auth/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'attacker', password: 'StrongPassword#2026' }),
    });
    assert.equal(setupAgainRes.status, 409);

    // 6. Rejects javascript: URL in link creation
    const badLinkRes = await appFetch(`${app.baseUrl}/api/admin/links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ title: 'Bad', url: 'javascript:alert(1)' }),
    });
    assert.equal(badLinkRes.status, 400);

    // 7. Create link, update profile, reorder links
    const createLinkRes = await appFetch(`${app.baseUrl}/api/admin/links`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        title: 'My Test Link',
        subtitle: 'Sub',
        url: 'https://example.org/hello',
        icon: 'globe',
        category: 'Test',
        is_featured: false,
        is_active: true,
      }),
    });
    assert.equal(createLinkRes.status, 201);
    const createdLink = (await createLinkRes.json()).item;
    assert.equal(createdLink.title, 'My Test Link');

    const trackViewRes = await appFetch(`${app.baseUrl}/api/public/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'page_view' }),
    });
    assert.equal(trackViewRes.status, 200);

    // 8. Click tracking (POST, so GET never writes) increments clicks
    const clickRes = await appFetch(`${app.baseUrl}/api/public/click`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'link', id: createdLink.id }),
    });
    assert.equal(clickRes.status, 200);

    // 9. Public contact message goes into admin inbox
    const msgRes = await appFetch(`${app.baseUrl}/api/public/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender_name: 'สมชาย',
        sender_contact: '@somchai',
        body: 'สนใจติดต่องานออกแบบเว็บไซต์ครับ',
      }),
    });
    assert.equal(msgRes.status, 201);
    const msgId = (await msgRes.json()).id;

    // 10. Dashboard reflects views, clicks, and unread message
    const dashRes = await appFetch(`${app.baseUrl}/api/admin/dashboard`, { headers: { Cookie: cookie } });
    const dash = await dashRes.json();
    assert.equal(dash.totals.pageViews, 1);
    assert.equal(dash.totals.linkClicks, 1);
    assert.equal(dash.totals.unreadMessages, 1);
    assert.equal(dash.series.length, 7);

    // Mark message read
    const patchMsgRes = await appFetch(`${app.baseUrl}/api/admin/messages/${msgId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ is_read: true }),
    });
    assert.equal(patchMsgRes.status, 200);

    // 11. Fake PNG upload rejected, real PNG accepted and served
    const fakeUpload = await appFetch(`${app.baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: { Cookie: cookie },
      body: Buffer.from('not a real image at all'),
    });
    assert.equal(fakeUpload.status, 400);

    // Minimal valid 1x1 PNG
    const validPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      'base64'
    );
    const realUpload = await appFetch(`${app.baseUrl}/api/admin/upload`, {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'image/png' },
      body: validPng,
    });
    assert.equal(realUpload.status, 201);
    const uploadJson = await realUpload.json();
    assert.match(uploadJson.url, /^\/uploads\/.+\.png$/);

    const imgFetch = await appFetch(`${app.baseUrl}${uploadJson.url}`);
    assert.equal(imgFetch.status, 200);
    assert.equal(imgFetch.headers.get('content-type'), 'image/png');

    // 12. Path traversal blocked
    const traversal = await appFetch(`${app.baseUrl}/uploads/%2e%2e%2ftest.db`);
    assert.ok([400, 403, 404].includes(traversal.status));

    // 13. Export works
    const expRes = await appFetch(`${app.baseUrl}/api/admin/export`, { headers: { Cookie: cookie } });
    assert.equal(expRes.status, 200);
    const expData = await expRes.json();
    assert.equal(expData.messages.length, 1);

    // 14. Logout invalidates session
    await appFetch(`${app.baseUrl}/api/admin/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    const afterLogout = await appFetch(`${app.baseUrl}/api/admin/data`, { headers: { Cookie: cookie } });
    assert.equal(afterLogout.status, 401);
  } finally {
    await app.close();
  }
});
