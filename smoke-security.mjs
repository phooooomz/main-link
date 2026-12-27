import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createAppServer } from './server/index.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-sec-'));
const { server } = createAppServer({
  dataDir: tmp, dbPath: path.join(tmp, 'b.db'), uploadsDir: path.join(tmp, 'u'),
  port: 0, host: '127.0.0.1',
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const port = server.address().port;

async function f(p, opts = {}) {
  const res = await fetch(base + p, { ...opts, headers: { Origin: `http://127.0.0.1:${port}`, ...(opts.headers || {}) } });
  const text = await res.text();
  return { status: res.status, headers: Object.fromEntries(res.headers.entries()), text };
}

function cookieHeader(res) {
  const raw = res.headers['set-cookie'];
  return raw ? raw.split(';')[0] : '';
}

let failures = 0;
function check(name, cond, detail = '') {
  if (cond) console.log('PASS:', name);
  else { console.log('FAIL:', name, detail); failures++; }
}

async function main() {
  const pub = await f('/api/public/biolink');
  check('1. public 200', pub.status === 200);

  const unauth = await f('/api/admin/links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'x', url: 'https://e.com' }) });
  check('2. unauth admin => 401', unauth.status === 401);

  const st = await f('/api/admin/auth/status');
  check('3. setupRequired true', JSON.parse(st.text).setupRequired === true);

  const setup = await f('/api/admin/auth/setup', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'owner', password: 'StrongPassword#2026' }),
  });
  check('4. setup 201', setup.status === 201);
  const cookie = cookieHeader(setup);
  check('4b. cookie HttpOnly', /HttpOnly/.test(setup.headers['set-cookie'] || ''));

  const badLink = await f('/api/admin/links', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ title: 'Bad', url: 'javascript:alert(1)' }),
  });
  check('5. javascript: URL => 400', badLink.status === 400);

  const cr = await f('/api/admin/links', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ title: 'Test', url: 'https://example.org/hello', icon: 'globe', is_active: true }),
  });
  check('6. create link 201', cr.status === 201);
  const lid = JSON.parse(cr.text).item.id;

  const click = await f('/api/public/click', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'link', id: lid }) });
  check('7. click tracked 200', click.status === 200);

  const trav = await f('/uploads/%2e%2e%2ftest.db');
  check('8. path traversal blocked', [400, 403, 404].includes(trav.status));

  const envFile = await f('/.env');
  check('9. /.env blocked => 404', envFile.status === 404);

  const logout = await f('/api/admin/auth/logout', { method: 'POST', headers: { Cookie: cookie } });
  check('10. logout 200', logout.status === 200);

  const adminPage = await f('/admin');
  check('11. /admin without session => 401', adminPage.status === 401);

  await new Promise(r => server.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failures === 0 ? '\nALL SECURITY SMOKE TESTS PASS' : `\n${failures} FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch(e => { console.error('FATAL', e); process.exit(1); });
