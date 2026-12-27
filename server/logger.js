import fs from 'node:fs';
import path from 'node:path';

export function createSecurityLogger(logFilePath = null) {
  let ready = false;
  if (logFilePath) {
    try {
      fs.mkdirSync(path.dirname(logFilePath), { recursive: true });
      ready = true;
    } catch {
      ready = false;
    }
  }

  return function logEvent(event, meta = {}) {
    const entry = {
      ts: new Date().toISOString(),
      event: String(event),
    };
    // Strict allowlist of non-sensitive fields only (never log passwords, tokens, cookies, bodies, or keys)
    if (meta.user !== undefined && meta.user !== null && meta.user !== '') {
      entry.user = String(meta.user).slice(0, 64);
    }
    if (meta.userId !== undefined && meta.userId !== null) {
      entry.userId = Number(meta.userId);
    }
    if (meta.ip) {
      entry.ip = String(meta.ip).slice(0, 64);
    }
    if (meta.method) {
      entry.method = String(meta.method).slice(0, 12);
    }
    if (meta.path) {
      entry.path = String(meta.path).slice(0, 160);
    }
    if (meta.status !== undefined) {
      entry.status = Number(meta.status);
    }
    if (meta.reason) {
      entry.reason = String(meta.reason).slice(0, 120);
    }

    const line = JSON.stringify(entry);
    if (event === 'server_error') {
      console.error(`[SEC] ${line}`);
    } else {
      console.log(`[SEC] ${line}`);
    }

    if (ready && logFilePath) {
      try {
        fs.appendFileSync(logFilePath, `${line}\n`, { mode: 0o600 });
      } catch {
        // Do not crash app if audit log disk write fails
      }
    }
  };
}
