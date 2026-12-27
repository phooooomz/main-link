import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRateLimiter,
  hashPassword,
  parseCookies,
  serializeCookie,
  verifyPassword,
} from '../server/auth.js';

test('scrypt hashPassword and verifyPassword work correctly', () => {
  const hash1 = hashPassword('SuperSecret99!');
  const hash2 = hashPassword('SuperSecret99!');
  assert.notEqual(hash1, hash2); // unique salt
  assert.equal(verifyPassword('SuperSecret99!', hash1), true);
  assert.equal(verifyPassword('WrongPassword', hash1), false);
  assert.equal(verifyPassword('SuperSecret99!', 'invalid-hash'), false);
});

test('cookie parsing and serialization round-trip safely', () => {
  const header = serializeCookie('bl_session', 'abc+123==', {
    maxAgeSeconds: 3600,
    httpOnly: true,
    sameSite: 'Lax',
    secure: true,
  });
  assert.match(header, /HttpOnly/);
  assert.match(header, /SameSite=Lax/);
  assert.match(header, /Secure/);

  const parsed = parseCookies(`other=1; ${header.split(';')[0]}`);
  assert.equal(parsed.bl_session, 'abc+123==');
  assert.equal(parsed.other, '1');
});

test('rate limiter blocks after maxAttempts and resets cleanly', () => {
  const limiter = createRateLimiter({ maxAttempts: 3, windowMs: 60_000 });
  const t = 1_000_000;
  assert.equal(limiter.check('1.2.3.4', t).allowed, true);
  limiter.hit('1.2.3.4', t);
  limiter.hit('1.2.3.4', t);
  limiter.hit('1.2.3.4', t);
  assert.equal(limiter.check('1.2.3.4', t + 1000).allowed, false);
  limiter.reset('1.2.3.4');
  assert.equal(limiter.check('1.2.3.4', t + 1000).allowed, true);
});
