import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

function loadDotEnvIfPresent(envPath) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Z0-9_]+$/.test(key)) continue;
    if (Object.hasOwn(process.env, key)) continue;
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

export function loadConfig(overrides = {}) {
  loadDotEnvIfPresent(path.join(ROOT_DIR, '.env'));

  const dataDir = path.resolve(overrides.dataDir || process.env.DATA_DIR || path.join(ROOT_DIR, 'data'));
  const dbPath = path.resolve(overrides.dbPath || process.env.DB_PATH || path.join(dataDir, 'biolink.db'));
  const uploadsDir = path.resolve(overrides.uploadsDir || process.env.UPLOADS_DIR || path.join(dataDir, 'uploads'));
  const publicDir = path.resolve(overrides.publicDir || path.join(ROOT_DIR, 'public'));
  const privateViewsDir = path.resolve(overrides.privateViewsDir || path.join(ROOT_DIR, 'server', 'views'));
  const securityLogPath = path.resolve(
    overrides.securityLogPath || process.env.SECURITY_LOG_PATH || path.join(dataDir, 'security.log')
  );

  const rawPort = String(overrides.port ?? process.env.PORT ?? '3000').trim();
  const port = Number.parseInt(rawPort, 10);
  if (!/^\d+$/.test(rawPort) || port < 0 || port > 65535) {
    throw new Error('Invalid environment variable PORT (must be an integer between 0 and 65535)');
  }

  const host = String(overrides.host ?? process.env.HOST ?? '0.0.0.0').trim() || '0.0.0.0';
  const nodeEnv = String(overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development').trim();
  const isProd = nodeEnv === 'production';

  const forceHttpsRaw = String(overrides.forceHttps ?? process.env.FORCE_HTTPS ?? '').toLowerCase();
  const forceHttps = forceHttpsRaw === 'true' || forceHttpsRaw === '1' || (isProd && forceHttpsRaw !== 'false');

  const trustProxyRaw = String(overrides.trustProxy ?? process.env.TRUST_PROXY ?? 'false').toLowerCase();
  const trustProxy = trustProxyRaw === 'true' || trustProxyRaw === '1';

  const allowedOriginsRaw = String(overrides.allowedOrigins ?? process.env.ALLOWED_ORIGINS ?? '');
  const allowedOrigins = allowedOriginsRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      try {
        return new URL(s).origin;
      } catch {
        throw new Error(`Invalid origin in ALLOWED_ORIGINS: "${s}"`);
      }
    });

  const adminUsername = String(overrides.adminUsername ?? process.env.ADMIN_USERNAME ?? 'admin').trim().toLowerCase();
  const adminPassword = String(overrides.adminPassword ?? process.env.ADMIN_PASSWORD ?? '');
  if (adminPassword && adminPassword.length < 8) {
    throw new Error('Invalid environment variable ADMIN_PASSWORD (must be at least 8 characters)');
  }

  return {
    rootDir: ROOT_DIR,
    publicDir,
    privateViewsDir,
    dataDir,
    dbPath,
    uploadsDir,
    securityLogPath,
    port,
    host,
    nodeEnv,
    isProd,
    forceHttps,
    trustProxy,
    allowedOrigins,
    maxUploadBytes: 2 * 1024 * 1024, // 2 MB
    maxJsonBytes: 512 * 1024, // 512 KB
    sessionCookieName: 'bl_session',
    sessionTtlMs: 7 * 24 * 60 * 60 * 1000, // 7 days
    adminUsername,
    adminPassword,
  };
}
