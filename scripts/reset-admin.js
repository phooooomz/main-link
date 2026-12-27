import { loadConfig } from '../server/config.js';
import { initDatabase } from '../server/db.js';
import { hashPassword } from '../server/auth.js';
import { validateUsername, validatePassword } from '../server/validation.js';

const [, , rawUsername, rawPassword] = process.argv;

if (!rawUsername || !rawPassword) {
  console.error('Usage: npm run reset-admin -- <username> <password>');
  process.exit(1);
}

const u = validateUsername(rawUsername);
if (!u.ok) {
  console.error(u.error);
  process.exit(1);
}

const p = validatePassword(rawPassword);
if (!p.ok) {
  console.error(p.error);
  process.exit(1);
}

const config = loadConfig();
const db = initDatabase(config);
const now = Date.now();
const hash = hashPassword(p.value);

const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(u.value);
if (existing) {
  db.prepare('UPDATE admins SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, now, existing.id);
  db.prepare('DELETE FROM sessions WHERE admin_id = ?').run(existing.id);
  console.log(`Updated password and cleared active sessions for admin "${u.value}".`);
} else {
  db.prepare(
    'INSERT INTO admins (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)'
  ).run(u.value, hash, now, now);
  console.log(`Created admin account "${u.value}".`);
}
db.close();
