// ตั้งค่าสำหรับ Cloudflare Pages Functions (D1 + Workers Runtime)
// อ่านค่าจาก env binding ของ wrangler.toml และ Environment Variables ของ Pages แทนไฟล์ .env

export function loadConfig(env = {}) {
  const nodeEnv = String(env.NODE_ENV ?? 'production').trim();
  const isProd = nodeEnv === 'production';

  const forceHttpsRaw = String(env.FORCE_HTTPS ?? '').toLowerCase();
  const forceHttps = forceHttpsRaw === 'true' || forceHttpsRaw === '1' || (isProd && forceHttpsRaw !== 'false');

  const trustProxyRaw = String(env.TRUST_PROXY ?? 'false').toLowerCase();
  const trustProxy = trustProxyRaw === 'true' || trustProxyRaw === '1';

  const allowedOriginsRaw = String(env.ALLOWED_ORIGINS ?? '');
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

  const adminUsername = String(env.ADMIN_USERNAME ?? 'admin').trim().toLowerCase();
  const adminPassword = String(env.ADMIN_PASSWORD ?? '');
  if (adminPassword && adminPassword.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters');
  }

  const port = Number.parseInt(String(env.PORT ?? '3000'), 10);
  const host = String(env.HOST ?? '0.0.0.0').trim() || '0.0.0.0';

  return {
    rootDir: '.',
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

export default { loadConfig };
