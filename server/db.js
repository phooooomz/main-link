import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.js';

export function todayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function initDatabase(config) {
  fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
  fs.mkdirSync(config.uploadsDir, { recursive: true });

  const db = new DatabaseSync(config.dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      admin_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES admins(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS profile (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      display_name TEXT NOT NULL,
      handle TEXT NOT NULL DEFAULT '',
      bio TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      status_text TEXT NOT NULL DEFAULT '',
      status_active INTEGER NOT NULL DEFAULT 1,
      verified INTEGER NOT NULL DEFAULT 1,
      seo_title TEXT NOT NULL DEFAULT '',
      footer_text TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      contact_line TEXT NOT NULL DEFAULT '',
      contact_location TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'link',
      category TEXT NOT NULL DEFAULT '',
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS socials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      platform TEXT NOT NULL,
      label TEXT NOT NULL,
      url TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS highlights (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      tag TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender_name TEXT NOT NULL,
      sender_contact TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      target_id INTEGER,
      day TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_analytics_day_type ON analytics_events(day, event_type);
    CREATE INDEX IF NOT EXISTS idx_links_sort ON links(sort_order, id);
    CREATE INDEX IF NOT EXISTS idx_socials_sort ON socials(sort_order, id);
    CREATE INDEX IF NOT EXISTS idx_highlights_sort ON highlights(sort_order, id);
  `);

  seedDefaults(db, config);
  return db;
}

function seedDefaults(db, config) {
  const now = Date.now();

  const profileExists = db.prepare('SELECT id FROM profile WHERE id = 1').get();
  if (!profileExists) {
    db.prepare(
      `INSERT INTO profile (
        id, display_name, handle, bio, avatar_url, status_text, status_active,
        verified, seo_title, footer_text, contact_email, contact_phone,
        contact_line, contact_location, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'Narin Studio',
      '@narin.studio',
      'นักออกแบบและสร้างสรรค์ผลิตภัณฑ์ดิจิทัล\nเน้นความเรียบง่าย ใช้งานจริง และรายละเอียดที่ตั้งใจ',
      '',
      'พร้อมรับงานใหม่',
      'Narin Studio — Minimal Biolink',
      '© 2026 Narin Studio',
      'hello@narin.studio',
      '089-000-0000',
      '@narinstudio',
      'กรุงเทพมหานคร, ประเทศไทย',
      now
    );

    const insertLink = db.prepare(
      `INSERT INTO links (title, subtitle, url, icon, category, is_featured, is_active, sort_order, clicks, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, 0, ?)`
    );
    insertLink.run(
      'ชมพอร์ตโฟลิโอล่าสุด 2026',
      'รวมงานออกแบบ UI/UX และเว็บไซต์มินิมอล',
      'https://example.com/portfolio',
      'sparkles',
      'แนะนำ',
      1,
      0,
      now
    );
    insertLink.run(
      'จองคิวปรึกษาโปรเจกต์',
      'พูดคุยขอบเขตงานและประเมินราคาฟรี 30 นาที',
      'https://example.com/booking',
      'calendar',
      'ติดต่องาน',
      0,
      1,
      now
    );
    insertLink.run(
      'ร้านค้าเทมเพลต & คอร์สเรียน',
      'ไฟล์ต้นแบบ Figma และคู่มือออกแบบ',
      'https://example.com/shop',
      'shopping-bag',
      'ทรัพยากร',
      0,
      2,
      now
    );
    insertLink.run(
      'อ่านบทความและโน้ตการทำงาน',
      'สรุปแนวคิดการออกแบบและเทคโนโลยีทุกสัปดาห์',
      'https://example.com/notes',
      'book',
      'ทรัพยากร',
      0,
      3,
      now
    );

    const insertSocial = db.prepare(
      'INSERT INTO socials (platform, label, url, is_active, sort_order, clicks) VALUES (?, ?, ?, 1, ?, 0)'
    );
    insertSocial.run('instagram', 'Instagram', 'https://instagram.com/', 0);
    insertSocial.run('tiktok', 'TikTok', 'https://tiktok.com/', 1);
    insertSocial.run('x', 'X', 'https://x.com/', 2);
    insertSocial.run('youtube', 'YouTube', 'https://youtube.com/', 3);
    insertSocial.run('mail', 'Email', 'mailto:hello@narin.studio', 4);

    const insertHighlight = db.prepare(
      `INSERT INTO highlights (title, tag, summary, image_url, url, is_active, sort_order, clicks, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, 0, ?)`
    );
    insertHighlight.run(
      'Monochrome Commerce',
      'UI/UX · WEB',
      'ออกแบบระบบร้านค้าออนไลน์โทนสีเทาดำ ลดขั้นตอนการสั่งซื้อลง 40%',
      '',
      'https://example.com/case-commerce',
      0,
      now
    );
    insertHighlight.run(
      'Quiet Notes App',
      'PRODUCT · MOBILE',
      'แอปจดบันทึกสไตล์มินิมอลที่ออกแบบมาให้โฟกัสกับข้อความอย่างแท้จริง',
      '',
      'https://example.com/case-notes',
      1,
      now
    );
    insertHighlight.run(
      'Design System Kit',
      'TEMPLATE',
      'ชุดคอมโพเนนต์และ Design Tokens พร้อมใช้งานสำหรับทีมโปรดักต์',
      '',
      'https://example.com/case-kit',
      2,
      now
    );
  }

  // Optional headless admin bootstrap via environment variable
  const adminCount = db.prepare('SELECT COUNT(*) AS count FROM admins').get().count;
  if (adminCount === 0 && config.adminPassword && config.adminPassword.length >= 8) {
    const username = String(config.adminUsername || 'admin').trim().toLowerCase();
    db.prepare(
      'INSERT INTO admins (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)'
    ).run(username, hashPassword(config.adminPassword), now, now);
  }
}

export function getPublicData(db) {
  const profile = db
    .prepare(
      `SELECT display_name, handle, bio, avatar_url, status_text, status_active,
              verified, seo_title, footer_text, contact_email, contact_phone,
              contact_line, contact_location
       FROM profile WHERE id = 1`
    )
    .get();

  const links = db
    .prepare(
      `SELECT id, title, subtitle, url, icon, category, is_featured, sort_order, clicks
       FROM links WHERE is_active = 1 ORDER BY is_featured DESC, sort_order ASC, id ASC`
    )
    .all();

  const socials = db
    .prepare(
      `SELECT id, platform, label, url, sort_order, clicks
       FROM socials WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`
    )
    .all();

  const highlights = db
    .prepare(
      `SELECT id, title, tag, summary, image_url, url, sort_order, clicks
       FROM highlights WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`
    )
    .all();

  return { profile, links, socials, highlights };
}

export function getDashboardStats(db) {
  const totals = {
    pageViews: db.prepare("SELECT COUNT(*) AS c FROM analytics_events WHERE event_type = 'page_view'").get().c,
    linkClicks: db.prepare("SELECT COUNT(*) AS c FROM analytics_events WHERE event_type = 'link_click'").get().c,
    socialClicks: db.prepare("SELECT COUNT(*) AS c FROM analytics_events WHERE event_type = 'social_click'").get().c,
    highlightClicks: db.prepare("SELECT COUNT(*) AS c FROM analytics_events WHERE event_type = 'highlight_click'").get().c,
    activeLinks: db.prepare('SELECT COUNT(*) AS c FROM links WHERE is_active = 1').get().c,
    totalLinks: db.prepare('SELECT COUNT(*) AS c FROM links').get().c,
    unreadMessages: db.prepare('SELECT COUNT(*) AS c FROM messages WHERE is_read = 0').get().c,
    totalMessages: db.prepare('SELECT COUNT(*) AS c FROM messages').get().c,
  };
  totals.totalClicks = totals.linkClicks + totals.socialClicks + totals.highlightClicks;
  totals.ctr = totals.pageViews > 0 ? Math.round((totals.totalClicks / totals.pageViews) * 1000) / 10 : 0;

  const days = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    days.push(todayKey(d));
  }

  const placeholders = days.map(() => '?').join(',');
  const rawSeries = db
    .prepare(
      `SELECT day, event_type, COUNT(*) AS count
       FROM analytics_events
       WHERE day IN (${placeholders})
       GROUP BY day, event_type`
    )
    .all(...days);

  const seriesMap = new Map(days.map((day) => [day, { day, views: 0, clicks: 0 }]));
  for (const row of rawSeries) {
    const item = seriesMap.get(row.day);
    if (!item) continue;
    if (row.event_type === 'page_view') item.views += row.count;
    else item.clicks += row.count;
  }

  const topLinks = db
    .prepare(
      `SELECT id, title, category, icon, clicks, is_active
       FROM links
       ORDER BY clicks DESC, sort_order ASC, id ASC
       LIMIT 6`
    )
    .all();

  return {
    totals,
    series: days.map((day) => seriesMap.get(day)),
    topLinks,
  };
}
