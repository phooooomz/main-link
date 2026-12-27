// Database access layer for Cloudflare D1 (SQLite serverless)
// ใช้งานผ่าน env.DB binding ของ Cloudflare Pages Functions

export function todayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// wrappers รองรับทั้ง D1 Database (env.DB.prepare(...).bind().first/all/run)
// และ node:sqlite (สำหรับทดสอบในเครื่อง ถ้าจำเป็น)
function first(db, sql, ...params) {
  if (db && typeof db.prepare === 'function' && typeof db.prepare(sql).bind === 'function') {
    return db.prepare(sql).bind(...params).first();
  }
  // fallback node:sqlite
  const stmt = db.prepare(sql);
  return stmt.get(...params);
}

function all(db, sql, ...params) {
  if (db && typeof db.prepare === 'function' && typeof db.prepare(sql).bind === 'function') {
    return db.prepare(sql).bind(...params).all();
  }
  const stmt = db.prepare(sql);
  return stmt.all(...params);
}

function run(db, sql, ...params) {
  if (db && typeof db.prepare === 'function' && typeof db.prepare(sql).bind === 'function') {
    return db.prepare(sql).bind(...params).run();
  }
  const stmt = db.prepare(sql);
  return stmt.run(...params);
}

export async function initDatabase(env) {
  const db = env.DB;

  db.prepare(`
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
  `).run();

  await seedDefaults(db, env);
  return db;
}

async function seedDefaults(db, env) {
  const now = Date.now();

  const profileExists = first(db, 'SELECT id FROM profile WHERE id = 1');
  if (!profileExists) {
    run(
      db,
      `INSERT INTO profile (
        id, display_name, handle, bio, avatar_url, status_text, status_active,
        verified, seo_title, footer_text, contact_email, contact_phone,
        contact_line, contact_location, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, 1, 1, ?, ?, ?, ?, ?, ?, ?)`,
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
    insertLink.bind(
      'ชมพอร์ตโฟลโอล่าสุด 2026',
      'รวมงานออกแบบ UI/UX และเว็บไซต์มินิมอล',
      'https://example.com/portfolio',
      'sparkles',
      'แนะนำ',
      1,
      0,
      now
    ).run();
    insertLink.bind(
      'จองคิวปรึกษาโปรเจกต์',
      'พูดคุยขอบเขตงานและประเมินราคาฟรี 30 นาที',
      'https://example.com/booking',
      'calendar',
      'ติดต่องาน',
      0,
      1,
      now
    ).run();
    insertLink.bind(
      'ร้านค้าเทมเพลต & คอร์สเรียน',
      'ไฟล์ต้นแบบ Figma และคู่มือออกแบบ',
      'https://example.com/shop',
      'shopping-bag',
      'ทรัพยากร',
      0,
      2,
      now
    ).run();
    insertLink.bind(
      'อ่านบทความและโน้ตการทำงาน',
      'สรุปแนวคิดการออกแบบและเทคโนโลยีทุกสัปดาห์',
      'https://example.com/notes',
      'book',
      'ทรัพยากร',
      0,
      3,
      now
    ).run();

    const insertSocial = db.prepare(
      'INSERT INTO socials (platform, label, url, is_active, sort_order, clicks) VALUES (?, ?, ?, 1, ?, 0)'
    );
    insertSocial.bind('instagram', 'Instagram', 'https://instagram.com/', 0).run();
    insertSocial.bind('tiktok', 'TikTok', 'https://tiktok.com/', 1).run();
    insertSocial.bind('x', 'X', 'https://x.com/', 2).run();
    insertSocial.bind('youtube', 'YouTube', 'https://youtube.com/', 3).run();
    insertSocial.bind('mail', 'Email', 'mailto:hello@narin.studio', 4).run();

    const insertHighlight = db.prepare(
      `INSERT INTO highlights (title, tag, summary, image_url, url, is_active, sort_order, clicks, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, 0, ?)`
    );
    insertHighlight.bind(
      'Monochrome Commerce',
      'UI/UX · WEB',
      'ออกแบบระบบร้านค้าออนไลน์โทนสีเทาดำ ลดขั้นตอนการสั่งซื้อลง 40%',
      '',
      'https://example.com/case-commerce',
      0,
      now
    ).run();
    insertHighlight.bind(
      'Quiet Notes App',
      'PRODUCT · MOBILE',
      'แอปจดบันทึกสไตล์มินิมอลที่ออกแบบมาให้โฟกัสกับข้อความอย่างแท้จริง',
      '',
      'https://example.com/case-notes',
      1,
      now
    ).run();
    insertHighlight.bind(
      'Design System Kit',
      'TEMPLATE',
      'ชุดคอมโพเนนต์และ Design Tokens พร้อมใช้งานสำหรับทีมโปรดักต์',
      '',
      'https://example.com/case-kit',
      2,
      now
    ).run();
  }

  // Optional headless admin bootstrap via environment variable
  const adminCount = first(db, 'SELECT COUNT(*) AS count FROM admins').count;
  const adminPassword = String(env.ADMIN_PASSWORD ?? '');
  if (adminCount === 0 && adminPassword && adminPassword.length >= 8) {
    const { hashPassword } = await import('./auth.js');
    const username = String(env.ADMIN_USERNAME ?? 'admin').trim().toLowerCase();
    run(
      db,
      'INSERT INTO admins (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)',
      username,
      hashPassword(adminPassword),
      now,
      now
    );
  }
}

export function getPublicData(db) {
  const profile = first(
    db,
    `SELECT display_name, handle, bio, avatar_url, status_text, status_active,
            verified, seo_title, footer_text, contact_email, contact_phone,
            contact_line, contact_location
     FROM profile WHERE id = 1`
  );

  const links = all(
    db,
    `SELECT id, title, subtitle, url, icon, category, is_featured, sort_order, clicks
     FROM links WHERE is_active = 1 ORDER BY is_featured DESC, sort_order ASC, id ASC`
  );

  const socials = all(
    db,
    `SELECT id, platform, label, url, sort_order, clicks
     FROM socials WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`
  );

  const highlights = all(
    db,
    `SELECT id, title, tag, summary, image_url, url, sort_order, clicks
     FROM highlights WHERE is_active = 1 ORDER BY sort_order ASC, id ASC`
  );

  return { profile, links, socials, highlights };
}

export function getDashboardStats(db) {
  const totals = {
    pageViews: first(db, "SELECT COUNT(*) AS c FROM analytics_events WHERE event_type = 'page_view'").c,
    linkClicks: first(db, "SELECT COUNT(*) AS c FROM analytics_events WHERE event_type = 'link_click'").c,
    socialClicks: first(db, "SELECT COUNT(*) AS c FROM analytics_events WHERE event_type = 'social_click'").c,
    highlightClicks: first(db, "SELECT COUNT(*) AS c FROM analytics_events WHERE event_type = 'highlight_click'").c,
    activeLinks: first(db, 'SELECT COUNT(*) AS c FROM links WHERE is_active = 1').c,
    totalLinks: first(db, 'SELECT COUNT(*) AS c FROM links').c,
    unreadMessages: first(db, 'SELECT COUNT(*) AS c FROM messages WHERE is_read = 0').c,
    totalMessages: first(db, 'SELECT COUNT(*) AS c FROM messages').c,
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
  const rawSeries = all(
    db,
    `SELECT day, event_type, COUNT(*) AS count
     FROM analytics_events
     WHERE day IN (${placeholders})
     GROUP BY day, event_type`,
    ...days
  );

  const seriesMap = new Map(days.map((day) => [day, { day, views: 0, clicks: 0 }]));
  for (const row of rawSeries) {
    const item = seriesMap.get(row.day);
    if (!item) continue;
    if (row.event_type === 'page_view') item.views += row.count;
    else item.clicks += row.count;
  }

  const topLinks = all(
    db,
    `SELECT id, title, category, icon, clicks, is_active
     FROM links
     ORDER BY clicks DESC, sort_order ASC, id ASC
     LIMIT 6`
  );

  return {
    totals,
    series: days.map((day) => seriesMap.get(day)),
    topLinks,
  };
}

export function recordEvent(db, eventType, targetId = null) {
  run(
    db,
    'INSERT INTO analytics_events (event_type, target_id, day, created_at) VALUES (?, ?, ?, ?)',
    eventType,
    targetId,
    todayKey(),
    Date.now()
  );
}
