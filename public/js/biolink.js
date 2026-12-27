import { createIcon } from './icons.js';

const toastEl = document.getElementById('toast');
let toastTimer = null;

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function initialsOf(name) {
  const parts = String(name || 'B').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

function setActiveTab(tabName) {
  const valid = ['links', 'highlights', 'contact'];
  const target = valid.includes(tabName) ? tabName : 'links';

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const selected = btn.dataset.tab === target;
    btn.setAttribute('aria-selected', selected ? 'true' : 'false');
  });

  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${target}`);
  });

  if (history.replaceState) {
    history.replaceState(null, '', target === 'links' ? window.location.pathname : `#${target}`);
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setupTabs() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  const initialHash = window.location.hash.replace('#', '');
  if (['links', 'highlights', 'contact'].includes(initialHash)) {
    setActiveTab(initialHash);
  }
}

function setupShareButton() {
  const shareBtn = document.getElementById('share-btn');
  shareBtn.appendChild(createIcon('share'));
  shareBtn.addEventListener('click', async () => {
    const url = window.location.href.split('#')[0];
    try {
      if (navigator.share) {
        await navigator.share({ title: document.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      showToast('คัดลอกลิงก์หน้านี้แล้ว');
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        showToast('คัดลอกลิงก์หน้านี้แล้ว');
      } catch {
        showToast(url);
      }
    }
  });
}

function renderProfile(profile, socials) {
  if (profile.seo_title) document.title = profile.seo_title;
  else document.title = profile.display_name || 'Biolink';

  const brandChip = document.getElementById('brand-chip-text');
  brandChip.textContent = profile.handle || profile.display_name || 'Biolink';

  const statusDotTop = document.getElementById('brand-chip-dot');
  statusDotTop.style.display = profile.status_active ? 'inline-block' : 'none';

  const avatarInner = document.getElementById('avatar-inner');
  avatarInner.replaceChildren();
  if (profile.avatar_url) {
    const img = document.createElement('img');
    img.src = profile.avatar_url;
    img.alt = profile.display_name || 'Profile avatar';
    img.loading = 'eager';
    img.addEventListener('error', () => {
      avatarInner.replaceChildren(document.createTextNode(initialsOf(profile.display_name)));
    });
    avatarInner.appendChild(img);
  } else {
    avatarInner.textContent = initialsOf(profile.display_name);
  }

  document.getElementById('avatar-status-dot').style.display = profile.status_active ? 'block' : 'none';
  document.getElementById('display-name').textContent = profile.display_name || '';

  const verifiedEl = document.getElementById('verified-badge');
  verifiedEl.replaceChildren();
  if (profile.verified) {
    verifiedEl.appendChild(createIcon('verified'));
    verifiedEl.style.display = 'inline-flex';
  } else {
    verifiedEl.style.display = 'none';
  }

  const handleEl = document.getElementById('handle-text');
  handleEl.textContent = profile.handle || '';
  handleEl.style.display = profile.handle ? 'block' : 'none';

  const bioEl = document.getElementById('bio-text');
  bioEl.textContent = profile.bio || '';
  bioEl.style.display = profile.bio ? 'block' : 'none';

  const statusPill = document.getElementById('status-pill');
  if (profile.status_active && profile.status_text) {
    document.getElementById('status-pill-text').textContent = profile.status_text;
    statusPill.style.display = 'inline-flex';
  } else {
    statusPill.style.display = 'none';
  }

  const socialsRow = document.getElementById('socials-row');
  socialsRow.replaceChildren();
  if (socials.length > 0) {
    for (const s of socials) {
      const a = el('a', 'social-pill');
      a.href = s.url;
      trackClick(a, 'social', s.id);
      a.target = s.url.startsWith('mailto:') || s.url.startsWith('tel:') ? '_self' : '_blank';
      a.rel = 'noopener noreferrer';
      a.setAttribute('aria-label', s.label || s.platform);
      a.title = s.label || s.platform;
      a.appendChild(createIcon(s.platform));
      socialsRow.appendChild(a);
    }
    socialsRow.style.display = 'flex';
  } else {
    socialsRow.style.display = 'none';
  }

  const footerText = document.getElementById('footer-text');
  footerText.textContent = profile.footer_text || '';
}

// นับการคลิกแบบไม่บล็อกการไปยังลิงก์ (ส่งตอนคลิก แล้วให้เบราว์เซอร์ไปต่อตามปกติ)
function trackClick(anchor, type, id) {
  anchor.addEventListener('click', () => {
    try {
      const payload = new Blob([JSON.stringify({ type, id })], { type: 'application/json' });
      if (!navigator.sendBeacon || !navigator.sendBeacon('/api/public/click', payload)) {
        fetch('/api/public/click', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type, id }),
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // นับไม่ได้ก็ไม่ต้องขัดการเปิดลิงก์
    }
  });
}

function buildLinkCard(link) {
  const a = el('a', `link-card${link.is_featured ? ' featured' : ''}`);
  a.href = link.url;
  trackClick(a, 'link', link.id);
  a.target = link.url.startsWith('mailto:') || link.url.startsWith('tel:') ? '_self' : '_blank';
  a.rel = 'noopener noreferrer';

  const iconBox = el('span', 'link-icon-box');
  iconBox.appendChild(createIcon(link.icon || 'link'));

  const meta = el('div', 'link-meta');
  meta.appendChild(el('div', 'link-title', link.title));
  if (link.subtitle) meta.appendChild(el('div', 'link-subtitle', link.subtitle));

  const arrow = el('span', 'link-arrow');
  arrow.appendChild(createIcon('arrow-up-right'));

  a.append(iconBox, meta, arrow);
  return a;
}

function renderLinks(links) {
  const container = document.getElementById('links-container');
  container.replaceChildren();

  if (!links || links.length === 0) {
    container.appendChild(el('div', 'empty-state', 'ยังไม่มีลิงก์ที่เปิดแสดงผล'));
    return;
  }

  const featured = links.filter((l) => l.is_featured);
  const regular = links.filter((l) => !l.is_featured);

  if (featured.length > 0) {
    const stack = el('div', 'links-stack');
    featured.forEach((l) => stack.appendChild(buildLinkCard(l)));
    container.appendChild(stack);
  }

  // Group regular links by category while keeping sort order
  const groups = new Map();
  for (const l of regular) {
    const cat = l.category || '';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(l);
  }

  for (const [cat, items] of groups) {
    if (cat) container.appendChild(el('div', 'section-label', cat));
    else if (featured.length > 0) container.appendChild(el('div', 'section-label', 'ลิงก์ทั้งหมด'));

    const stack = el('div', 'links-stack');
    items.forEach((l) => stack.appendChild(buildLinkCard(l)));
    container.appendChild(stack);
  }
}

function renderHighlights(highlights) {
  const container = document.getElementById('highlights-container');
  container.replaceChildren();

  if (!highlights || highlights.length === 0) {
    container.appendChild(el('div', 'empty-state', 'ยังไม่มีรายการไฮไลต์ในขณะนี้'));
    return;
  }

  const grid = el('div', 'highlights-grid');
  for (const h of highlights) {
    const card = h.url ? el('a', 'highlight-card') : el('article', 'highlight-card');
    if (h.url) {
      card.href = h.url;
      trackClick(card, 'highlight', h.id);
      card.target = h.url.startsWith('mailto:') || h.url.startsWith('tel:') ? '_self' : '_blank';
      card.rel = 'noopener noreferrer';
    }

    const cover = el('div', 'highlight-cover');
    if (h.image_url) {
      const img = document.createElement('img');
      img.src = h.image_url;
      img.alt = h.title;
      img.loading = 'lazy';
      cover.appendChild(img);
    } else {
      const ph = el('span', 'highlight-cover-placeholder');
      ph.appendChild(createIcon('sparkles'));
      ph.appendChild(document.createTextNode(h.tag || 'HIGHLIGHT'));
      cover.appendChild(ph);
    }

    const body = el('div', 'highlight-body');
    const top = el('div', 'highlight-top');
    if (h.tag) top.appendChild(el('span', 'highlight-tag', h.tag));
    else top.appendChild(el('span'));
    if (h.url) {
      const arrow = el('span', 'link-arrow');
      arrow.appendChild(createIcon('arrow-up-right'));
      top.appendChild(arrow);
    }

    body.appendChild(top);
    body.appendChild(el('h3', 'highlight-title', h.title));
    if (h.summary) body.appendChild(el('p', 'highlight-summary', h.summary));

    card.append(cover, body);
    grid.appendChild(card);
  }
  container.appendChild(grid);
}

function renderContact(profile) {
  const list = document.getElementById('contact-list');
  list.replaceChildren();

  const items = [
    { label: 'อีเมล', value: profile.contact_email, icon: 'mail', copyable: true },
    { label: 'LINE', value: profile.contact_line, icon: 'line', copyable: true },
    { label: 'โทรศัพท์', value: profile.contact_phone, icon: 'phone', copyable: true },
    { label: 'ที่ตั้ง', value: profile.contact_location, icon: 'map-pin', copyable: false },
  ].filter((item) => item.value);

  for (const item of items) {
    const row = el('div', 'contact-row');
    const iconBox = el('span', 'contact-row-icon');
    iconBox.appendChild(createIcon(item.icon));

    const info = el('div', 'contact-row-info');
    info.appendChild(el('div', 'contact-row-label', item.label));
    info.appendChild(el('div', 'contact-row-value', item.value));

    row.append(iconBox, info);
    if (item.copyable) {
      const copyBtn = el('button', 'copy-btn');
      copyBtn.type = 'button';
      copyBtn.appendChild(createIcon('copy'));
      copyBtn.appendChild(document.createTextNode('คัดลอก'));
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(item.value);
          showToast(`คัดลอก${item.label}แล้ว`);
        } catch {
          showToast(item.value);
        }
      });
      row.appendChild(copyBtn);
    }
    list.appendChild(row);
  }
}

function setupContactForm() {
  const form = document.getElementById('contact-form');
  const submitBtn = document.getElementById('contact-submit');
  const feedback = document.getElementById('contact-feedback');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    feedback.className = 'form-feedback';
    feedback.textContent = '';

    const payload = {
      sender_name: form.sender_name.value.trim(),
      sender_contact: form.sender_contact.value.trim(),
      body: form.body.value.trim(),
      website: form.website.value,
    };

    submitBtn.disabled = true;
    submitBtn.textContent = 'กำลังส่ง...';
    try {
      const res = await fetch('/api/public/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        feedback.className = 'form-feedback err';
        feedback.textContent = data.error || 'ส่งข้อความไม่สำเร็จ';
      } else {
        form.reset();
        feedback.className = 'form-feedback ok';
        feedback.textContent = 'ส่งข้อความเรียบร้อยแล้ว ขอบคุณที่ติดต่อครับ';
        showToast('ส่งข้อความถึงแอดมินแล้ว');
      }
    } catch {
      feedback.className = 'form-feedback err';
      feedback.textContent = 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'ส่งข้อความ';
    }
  });
}

function hydrateStaticIcons() {
  document.getElementById('tab-icon-links').appendChild(createIcon('home'));
  document.getElementById('tab-icon-highlights').appendChild(createIcon('grid'));
  document.getElementById('tab-icon-contact').appendChild(createIcon('send'));
}

async function init() {
  hydrateStaticIcons();
  setupTabs();
  setupShareButton();
  setupContactForm();

  try {
    const res = await fetch('/api/public/biolink');
    if (!res.ok) throw new Error('Failed to load');
    const data = await res.json();
    renderProfile(data.profile || {}, data.socials || []);
    renderLinks(data.links || []);
    renderHighlights(data.highlights || []);
    renderContact(data.profile || {});

    // Track page view quietly (once per sessionStorage view)
    if (!sessionStorage.getItem('bl_viewed')) {
      sessionStorage.setItem('bl_viewed', '1');
      fetch('/api/public/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'page_view' }),
      }).catch(() => {});
    }
  } catch {
    document.getElementById('links-container').replaceChildren(
      el('div', 'empty-state', 'ไม่สามารถโหลดข้อมูลได้ในขณะนี้ กรุณาลองรีเฟรชอีกครั้ง')
    );
  }
}

init();
