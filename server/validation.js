export const ALLOWED_ICONS = new Set([
  'link',
  'globe',
  'shopping-bag',
  'message',
  'mail',
  'phone',
  'video',
  'camera',
  'music',
  'code',
  'book',
  'calendar',
  'map-pin',
  'sparkles',
  'file-text',
  'coffee',
  'briefcase',
  'download',
  'heart',
  'send',
]);

export const ALLOWED_SOCIAL_PLATFORMS = new Set([
  'instagram',
  'tiktok',
  'x',
  'youtube',
  'facebook',
  'line',
  'github',
  'linkedin',
  'mail',
  'globe',
]);

export function cleanText(value, maxLen = 200, { allowNewlines = false } = {}) {
  if (typeof value !== 'string') return '';
  let text = value.replace(/\0/g, '').trim();
  if (!allowNewlines) {
    text = text.replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ');
  } else {
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  }
  return text.length > maxLen ? text.slice(0, maxLen) : text;
}

function isOptionalString(value) {
  return value === undefined || value === null || typeof value === 'string';
}

function isValidFlag(value) {
  return value === undefined || value === true || value === false || value === 0 || value === 1;
}

export function normalizeUrl(value, { allowEmpty = false, allowRelativeUpload = false, allowMailTel = true } = {}) {
  if (value === undefined || value === null) {
    return allowEmpty ? { ok: true, value: '' } : { ok: false, error: 'กรุณากรอกลิงก์ URL' };
  }
  if (typeof value !== 'string') {
    return { ok: false, error: 'รูปแบบ URL ไม่ถูกต้อง' };
  }
  const raw = value.trim();
  if (!raw) {
    return allowEmpty ? { ok: true, value: '' } : { ok: false, error: 'กรุณากรอกลิงก์ URL' };
  }
  if (raw.length > 2048 || /[\x00-\x1f\x7f]/.test(raw)) {
    return { ok: false, error: 'รูปแบบ URL ไม่ถูกต้อง' };
  }
  if (allowRelativeUpload && /^\/uploads\/[a-zA-Z0-9._-]+$/.test(raw)) {
    if (raw.includes('..')) {
      return { ok: false, error: 'เส้นทางไฟล์ไม่ถูกต้อง' };
    }
    return { ok: true, value: raw };
  }

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: 'URL ต้องขึ้นต้นด้วย https:// หรือ http://' };
  }

  const protocol = parsed.protocol.toLowerCase();
  const allowed = allowMailTel ? ['https:', 'http:', 'mailto:', 'tel:'] : ['https:', 'http:'];

  if (!allowed.includes(protocol)) {
    return { ok: false, error: 'ไม่อนุญาตให้ใช้โปรโตคอล URL นี้' };
  }

  return { ok: true, value: parsed.toString() };
}

export function normalizeBool(value) {
  return value === true || value === 1 ? 1 : 0;
}

export function normalizeIcon(value) {
  const icon = cleanText(typeof value === 'string' ? value : 'link', 32).toLowerCase();
  return ALLOWED_ICONS.has(icon) ? icon : 'link';
}

export function normalizeSocialPlatform(value) {
  const platform = cleanText(typeof value === 'string' ? value : 'globe', 32).toLowerCase();
  return ALLOWED_SOCIAL_PLATFORMS.has(platform) ? platform : 'globe';
}

export function validateUsername(value) {
  if (typeof value !== 'string') {
    return { ok: false, error: 'ชื่อผู้ใช้ต้องเป็นข้อความ 3-32 ตัวอักษร' };
  }
  const username = cleanText(value, 32).toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
    return { ok: false, error: 'ชื่อผู้ใช้ต้องยาว 3-32 ตัวอักษร (a-z, 0-9, ., _, -)' };
  }
  return { ok: true, value: username };
}

export function validatePassword(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
    return { ok: false, error: 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร (ไม่เกิน 128 ตัวอักษร)' };
  }
  return { ok: true, value };
}

export function validateProfileInput(body = {}) {
  const stringFields = [
    ['display_name', 80],
    ['handle', 60],
    ['bio', 400],
    ['status_text', 60],
    ['seo_title', 100],
    ['footer_text', 120],
    ['contact_email', 120],
    ['contact_phone', 40],
    ['contact_line', 80],
    ['contact_location', 120],
  ];

  for (const [field, maxLen] of stringFields) {
    if (!isOptionalString(body[field])) {
      return { ok: false, error: `ข้อมูลช่อง ${field} ไม่ถูกต้อง` };
    }
    if (typeof body[field] === 'string' && body[field].length > maxLen) {
      return { ok: false, error: `ข้อมูลช่อง ${field} ยาวเกิน ${maxLen} ตัวอักษร` };
    }
  }

  if (!isValidFlag(body.status_active) || !isValidFlag(body.verified)) {
    return { ok: false, error: 'ค่าสถานะต้องเป็น true หรือ false' };
  }

  const displayName = cleanText(body.display_name, 80);
  if (!displayName) {
    return { ok: false, error: 'กรุณากรอกชื่อแสดงผล' };
  }

  const contactEmail = cleanText(body.contact_email, 120);
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    return { ok: false, error: 'รูปแบบอีเมลติดต่อไม่ถูกต้อง' };
  }

  const avatar = normalizeUrl(body.avatar_url, {
    allowEmpty: true,
    allowRelativeUpload: true,
    allowMailTel: false,
  });
  if (!avatar.ok) {
    return { ok: false, error: `รูปโปรไฟล์: ${avatar.error}` };
  }

  return {
    ok: true,
    data: {
      display_name: displayName,
      handle: cleanText(body.handle, 60),
      bio: cleanText(body.bio, 400, { allowNewlines: true }),
      avatar_url: avatar.value,
      status_text: cleanText(body.status_text, 60),
      status_active: normalizeBool(body.status_active),
      verified: normalizeBool(body.verified),
      seo_title: cleanText(body.seo_title, 100),
      footer_text: cleanText(body.footer_text, 120),
      contact_email: contactEmail,
      contact_phone: cleanText(body.contact_phone, 40),
      contact_line: cleanText(body.contact_line, 80),
      contact_location: cleanText(body.contact_location, 120),
    },
  };
}

export function validateLinkInput(body = {}) {
  if (!isOptionalString(body.title) || !isOptionalString(body.subtitle) || !isOptionalString(body.category) || !isOptionalString(body.icon)) {
    return { ok: false, error: 'ชนิดข้อมูลลิงก์ไม่ถูกต้อง' };
  }
  if (!isValidFlag(body.is_featured) || !isValidFlag(body.is_active)) {
    return { ok: false, error: 'ค่าสถานะต้องเป็น true หรือ false' };
  }
  if (typeof body.title === 'string' && body.title.length > 80) {
    return { ok: false, error: 'ชื่อลิงก์ยาวเกิน 80 ตัวอักษร' };
  }
  if (typeof body.subtitle === 'string' && body.subtitle.length > 120) {
    return { ok: false, error: 'คำอธิบายรองยาวเกิน 120 ตัวอักษร' };
  }
  if (typeof body.category === 'string' && body.category.length > 40) {
    return { ok: false, error: 'หมวดหมู่ยาวเกิน 40 ตัวอักษร' };
  }

  const title = cleanText(body.title, 80);
  if (!title) {
    return { ok: false, error: 'กรุณากรอกชื่อลิงก์' };
  }
  const url = normalizeUrl(body.url, { allowEmpty: false, allowRelativeUpload: false, allowMailTel: true });
  if (!url.ok) {
    return { ok: false, error: url.error };
  }

  return {
    ok: true,
    data: {
      title,
      subtitle: cleanText(body.subtitle, 120),
      url: url.value,
      icon: normalizeIcon(body.icon),
      category: cleanText(body.category, 40),
      is_featured: normalizeBool(body.is_featured),
      is_active: body.is_active === undefined ? 1 : normalizeBool(body.is_active),
    },
  };
}

export function validateSocialInput(body = {}) {
  if (!isOptionalString(body.platform) || !isOptionalString(body.label)) {
    return { ok: false, error: 'ชนิดข้อมูลโซเชียลไม่ถูกต้อง' };
  }
  if (!isValidFlag(body.is_active)) {
    return { ok: false, error: 'ค่าสถานะต้องเป็น true หรือ false' };
  }
  if (typeof body.label === 'string' && body.label.length > 40) {
    return { ok: false, error: 'ชื่อโซเชียลยาวเกิน 40 ตัวอักษร' };
  }
  const platform = normalizeSocialPlatform(body.platform);
  const label = cleanText(body.label, 40) || platform;
  const url = normalizeUrl(body.url, { allowEmpty: false, allowRelativeUpload: false, allowMailTel: true });
  if (!url.ok) {
    return { ok: false, error: url.error };
  }
  return {
    ok: true,
    data: {
      platform,
      label,
      url: url.value,
      is_active: body.is_active === undefined ? 1 : normalizeBool(body.is_active),
    },
  };
}

export function validateHighlightInput(body = {}) {
  if (!isOptionalString(body.title) || !isOptionalString(body.tag) || !isOptionalString(body.summary)) {
    return { ok: false, error: 'ชนิดข้อมูลไฮไลต์ไม่ถูกต้อง' };
  }
  if (!isValidFlag(body.is_active)) {
    return { ok: false, error: 'ค่าสถานะต้องเป็น true หรือ false' };
  }
  if (typeof body.title === 'string' && body.title.length > 80) {
    return { ok: false, error: 'ชื่อไฮไลต์ยาวเกิน 80 ตัวอักษร' };
  }
  if (typeof body.tag === 'string' && body.tag.length > 32) {
    return { ok: false, error: 'แท็กยาวเกิน 32 ตัวอักษร' };
  }
  if (typeof body.summary === 'string' && body.summary.length > 280) {
    return { ok: false, error: 'รายละเอียดย่อยยาวเกิน 280 ตัวอักษร' };
  }

  const title = cleanText(body.title, 80);
  if (!title) {
    return { ok: false, error: 'กรุณากรอกชื่อไฮไลต์' };
  }
  const summary = cleanText(body.summary, 280, { allowNewlines: true });
  const tag = cleanText(body.tag, 32);

  const image = normalizeUrl(body.image_url, {
    allowEmpty: true,
    allowRelativeUpload: true,
    allowMailTel: false,
  });
  if (!image.ok) {
    return { ok: false, error: `รูปภาพไฮไลต์: ${image.error}` };
  }

  const url = normalizeUrl(body.url, {
    allowEmpty: true,
    allowRelativeUpload: false,
    allowMailTel: true,
  });
  if (!url.ok) {
    return { ok: false, error: url.error };
  }

  return {
    ok: true,
    data: {
      title,
      tag,
      summary,
      image_url: image.value,
      url: url.value,
      is_active: body.is_active === undefined ? 1 : normalizeBool(body.is_active),
    },
  };
}

export function validateMessageInput(body = {}) {
  if (
    typeof body.sender_name !== 'string' ||
    typeof body.sender_contact !== 'string' ||
    typeof body.body !== 'string'
  ) {
    return { ok: false, error: 'ข้อมูลข้อความต้องเป็นตัวหนังสือเท่านั้น' };
  }
  if (body.sender_name.length > 80) {
    return { ok: false, error: 'ชื่อยาวเกิน 80 ตัวอักษร' };
  }
  if (body.sender_contact.length > 120) {
    return { ok: false, error: 'ช่องทางติดต่อกลับยาวเกิน 120 ตัวอักษร' };
  }
  if (body.body.length > 1000) {
    return { ok: false, error: 'ข้อความยาวเกิน 1,000 ตัวอักษร' };
  }

  const senderName = cleanText(body.sender_name, 80);
  const senderContact = cleanText(body.sender_contact, 120);
  const messageBody = cleanText(body.body, 1000, { allowNewlines: true });

  if (!senderName) {
    return { ok: false, error: 'กรุณากรอกชื่อของคุณ' };
  }
  if (!senderContact) {
    return { ok: false, error: 'กรุณากรอกช่องทางติดต่อกลับ (อีเมล / LINE / เบอร์โทร)' };
  }
  if (!messageBody || messageBody.length < 3) {
    return { ok: false, error: 'กรุณากรอกข้อความอย่างน้อย 3 ตัวอักษร' };
  }

  return {
    ok: true,
    data: {
      sender_name: senderName,
      sender_contact: senderContact,
      body: messageBody,
    },
  };
}

export function validateOrderIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200) {
    return { ok: false, error: 'รายการลำดับไม่ถูกต้อง' };
  }
  const clean = [];
  const seen = new Set();
  for (const id of ids) {
    if (typeof id !== 'number' && !(typeof id === 'string' && /^\d+$/.test(id))) {
      return { ok: false, error: 'รหัสรายการต้องเป็นตัวเลขจำนวนเต็มบวก' };
    }
    const n = Number(id);
    if (!Number.isInteger(n) || n <= 0 || seen.has(n)) {
      return { ok: false, error: 'รหัสรายการไม่ถูกต้อง' };
    }
    seen.add(n);
    clean.push(n);
  }
  return { ok: true, value: clean };
}

export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }

  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return { mime: 'image/gif', ext: '.gif' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: '.webp' };
  }

  return null;
}
