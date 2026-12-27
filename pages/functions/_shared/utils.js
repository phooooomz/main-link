// Shared response / request helpers for Cloudflare Pages Functions

export function sendJson(res, status, payload, { corsOrigin } = {}) {
  const body = JSON.stringify(payload);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (corsOrigin) headers['Access-Control-Allow-Origin'] = corsOrigin;
  return new Response(body, { status, headers });
}

export function errorJson(res, status, message, { corsOrigin } = {}) {
  return sendJson(res, status, { error: message }, { corsOrigin });
}

function getClientIp(req, trustProxy = false) {
  if (trustProxy) {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    const connectingIp = req.headers.get('cf-connecting-ip');
    if (connectingIp) return connectingIp;
  }
  return req.headers.get('cf-connecting-ip') || 'unknown';
}

function requestOrigin(req) {
  const origin = req.headers.get('origin');
  if (origin) return origin;
  const referer = req.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).origin;
    } catch {
      return null;
    }
  }
  return null;
}

export function originAllowed(origin, allowedOrigins, req, config) {
  if (!origin) return false;
  if (allowedOrigins.length > 0) {
    try {
      return allowedOrigins.includes(new URL(origin).origin);
    } catch {
      return false;
    }
  }
  // fallback: same-origin ตาม host ของคำขอ
  const host = req.headers.get('host') || '';
  return origin === `https://${host}` || origin === `http://${host}`;
}

export function pathOnly(url) {
  return String(url || '').split('?')[0].slice(0, 160);
}

export function parsePositiveId(raw) {
  if (!/^\d+$/.test(String(raw))) return null;
  const n = Number.parseInt(String(raw), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function readJsonBody(req, maxBytes) {
  const contentLength = req.headers.get('content-length');
  if (contentLength && Number.parseInt(contentLength, 10) > maxBytes) {
    throw Object.assign(new Error('ขนาดข้อมูลเกินกำหนด'), { status: 413 });
  }
  const raw = await req.arrayBuffer();
  if (raw.byteLength === 0) return {};
  if (raw.byteLength > maxBytes) {
    throw Object.assign(new Error('ขนาดข้อมูลเกินกำหนด'), { status: 413 });
  }
  try {
    const parsed = JSON.parse(new TextDecoder().decode(raw));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected JSON object');
    }
    return parsed;
  } catch {
    throw Object.assign(new Error('รูปแบบ JSON ไม่ถูกต้อง'), { status: 400 });
  }
}

export const CLICK_TARGETS = {
  link: { table: 'links', event: 'link_click' },
  social: { table: 'socials', event: 'social_click' },
  highlight: { table: 'highlights', event: 'highlight_click' },
};

export { getClientIp, requestOrigin, pathOnly, parsePositiveId, originAllowed };

