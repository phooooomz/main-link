import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectImageType,
  normalizeUrl,
  validateLinkInput,
  validateMessageInput,
  validateOrderIds,
  validatePassword,
  validateProfileInput,
  validateUsername,
} from '../server/validation.js';

test('normalizeUrl allows https, http, mailto, tel and blocks javascript/data', () => {
  assert.equal(normalizeUrl('https://example.com/test').ok, true);
  assert.equal(normalizeUrl('http://example.com').ok, true);
  assert.equal(normalizeUrl('mailto:hi@example.com').ok, true);
  assert.equal(normalizeUrl('tel:+66812345678').ok, true);

  assert.equal(normalizeUrl('javascript:alert(1)').ok, false);
  assert.equal(normalizeUrl('JAVASCRIPT:alert(1)').ok, false);
  assert.equal(normalizeUrl('data:text/html,<script>alert(1)</script>').ok, false);
  assert.equal(normalizeUrl('vbscript:msgbox(1)').ok, false);
  assert.equal(normalizeUrl('/uploads/abc-123.png', { allowRelativeUpload: true }).ok, true);
  assert.equal(normalizeUrl('/uploads/../biolink.db', { allowRelativeUpload: true }).ok, false);
});

test('validateProfileInput rejects bad email and javascript avatar URL', () => {
  const good = validateProfileInput({
    display_name: 'Demo Studio',
    handle: '@demo',
    bio: 'Line 1\nLine 2',
    avatar_url: '/uploads/avatar.png',
    contact_email: 'hello@demo.com',
  });
  assert.equal(good.ok, true);
  assert.equal(good.data.display_name, 'Demo Studio');

  const badUrl = validateProfileInput({
    display_name: 'Demo',
    avatar_url: 'javascript:alert(1)',
  });
  assert.equal(badUrl.ok, false);

  const badEmail = validateProfileInput({
    display_name: 'Demo',
    contact_email: 'not-an-email',
  });
  assert.equal(badEmail.ok, false);
});

test('validateLinkInput and validateMessageInput enforce required fields', () => {
  assert.equal(validateLinkInput({ title: '', url: 'https://example.com' }).ok, false);
  assert.equal(validateLinkInput({ title: 'Site', url: 'javascript:void(0)' }).ok, false);

  const link = validateLinkInput({ title: 'Site', url: 'https://example.com', icon: 'invalid-icon' });
  assert.equal(link.ok, true);
  assert.equal(link.data.icon, 'link');

  assert.equal(validateMessageInput({ sender_name: 'A', sender_contact: 'a@b.co', body: 'hi' }).ok, false);
  assert.equal(validateMessageInput({ sender_name: 'A', sender_contact: 'a@b.co', body: 'สวัสดีครับ' }).ok, true);
});

test('validateUsername, validatePassword, validateOrderIds', () => {
  assert.equal(validateUsername('admin').ok, true);
  assert.equal(validateUsername('ab').ok, false);
  assert.equal(validateUsername('bad user!').ok, false);

  assert.equal(validatePassword('1234567').ok, false);
  assert.equal(validatePassword('strongpass123').ok, true);

  assert.deepEqual(validateOrderIds([3, 1, 2]), { ok: true, value: [3, 1, 2] });
  assert.equal(validateOrderIds([1, 1]).ok, false);
  assert.equal(validateOrderIds([]).ok, false);
});

test('detectImageType identifies real image magic bytes and rejects fake files', () => {
  const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  assert.deepEqual(detectImageType(pngHeader), { mime: 'image/png', ext: '.png' });

  const jpgHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
  assert.deepEqual(detectImageType(jpgHeader), { mime: 'image/jpeg', ext: '.jpg' });

  const fakePng = Buffer.from('<html><script>alert(1)</script></html>');
  assert.equal(detectImageType(fakePng), null);
});
