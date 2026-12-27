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

async function fetchWithTimeout(url, opts = {}, ms = 5000) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { ...opts, signal: controller.signal });
    const text = await res.text();
    return { status: res.status, headers: Object.fromEntries(res.headers.entries()), text };
  } finally {
    clearTimeout(t);
  }
}

async function main() {
  const tests = [
    ['GET', '/api/public/biolink'],
    ['GET', '/api/admin/auth/status'],
    ['POST', '/api/admin/auth/setup', { username: 'owner', password: 'StrongPassword#2026' }],
    ['GET', '/api/admin/auth/status'],
  ];
  for (const [m, p, body] of tests) {
    const r = await fetchWithTimeout(base + p, m === 'POST' ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { method: m });
    console.log(m, p, '=>', r.status, r.text.slice(0, 120).replace(/\n/g, ' '));
  }
  await new Promise(r => server.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('DONE');
}
main().catch(e => { console.error('FATAL', e); process.exit(1); });
