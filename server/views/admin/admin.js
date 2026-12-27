import { createIcon, LINK_ICON_OPTIONS, SOCIAL_PLATFORM_OPTIONS } from './icons.js';

const appEl = document.getElementById('app');
const toastEl = document.getElementById('toast');
const modalBackdrop = document.getElementById('modal-backdrop');
const modalTitleEl = document.getElementById('modal-title');
const modalBodyEl = document.getElementById('modal-body');

let toastTimer = null;
let state = {
  username: '',
  activeSection: 'overview',
  dashboard: null,
  profile: null,
  links: [],
  socials: [],
  highlights: [],
  messages: [],
};

const NAV_ITEMS = [
  { id: 'overview', label: 'ภาพรวม', icon: 'chart' },
  { id: 'profile', label: 'โปรไฟล์', icon: 'user' },
  { id: 'links', label: 'ลิงก์', icon: 'link' },
  { id: 'socials', label: 'โซเชียล', icon: 'globe' },
  { id: 'highlights', label: 'ไฮไลต์', icon: 'grid' },
  { id: 'messages', label: 'ข้อความ', icon: 'inbox' },
  { id: 'settings', label: 'ตั้งค่า', icon: 'shield' },
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2500);
}

function closeModal() {
  modalBackdrop.classList.remove('open');
  modalBodyEl.replaceChildren();
}

document.getElementById('modal-close').addEventListener('click', closeModal);
modalBackdrop.addEventListener('click', (e) => {
  if (e.target === modalBackdrop) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalBackdrop.classList.contains('open')) closeModal();
});

function openModal(title, contentNode) {
  modalTitleEl.textContent = title;
  modalBodyEl.replaceChildren(contentNode);
  modalBackdrop.classList.add('open');
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof Blob) && !(options.body instanceof File)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(options.headers || {}),
    },
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    if (res.status === 401 && !url.includes('/auth/')) {
      renderAuthScreen(false);
    }
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function uploadImageFile(file) {
  if (!file) return null;
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('ไฟล์รูปต้องมีขนาดไม่เกิน 2 MB');
  }
  const data = await api('/api/admin/upload', {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  return data.url;
}

function formatDate(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('th-TH', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  } catch {
    return '';
  }
}

function formatShortDay(dayStr) {
  if (!dayStr) return '';
  const [, m, d] = dayStr.split('-');
  return `${Number(d)}/${Number(m)}`;
}

// ===== Auth Screens =====
function renderAuthScreen(setupRequired) {
  const screen = el('div', 'auth-screen');
  const card = el('div', 'auth-card');

  const brand = el('div', 'auth-brand');
  brand.append(createIcon('shield'), el('span', '', 'Biolink Admin'));

  const title = el(
    'h1',
    'auth-title',
    setupRequired ? 'ตั้งค่าบัญชีแอดมินครั้งแรก' : 'เข้าสู่ระบบผู้ดูแล'
  );
  const sub = el(
    'p',
    'auth-subtitle',
    setupRequired
      ? 'สร้างชื่อผู้ใช้และรหัสผ่านแอดมิน (อย่างน้อย 8 ตัวอักษร) ข้อมูลจะถูกเข้ารหัสเก็บในฐานข้อมูล SQLite'
      : 'กรอกชื่อผู้ใช้และรหัสผ่านเพื่อจัดการหน้า Biolink ของคุณ'
  );

  const form = el('form');

  const userField = el('div', 'field');
  const userLabel = el('label', '', 'ชื่อผู้ใช้');
  userLabel.htmlFor = 'auth-username';
  const userInput = el('input', 'input');
  userInput.id = 'auth-username';
  userInput.name = 'username';
  userInput.required = true;
  userInput.autocomplete = 'username';
  userInput.placeholder = 'admin';
  userInput.value = setupRequired ? 'admin' : '';
  userField.append(userLabel, userInput);

  const passField = el('div', 'field');
  const passLabel = el('label', '', 'รหัสผ่าน');
  passLabel.htmlFor = 'auth-password';
  const passInput = el('input', 'input');
  passInput.id = 'auth-password';
  passInput.name = 'password';
  passInput.type = 'password';
  passInput.required = true;
  passInput.minLength = setupRequired ? 8 : 1;
  passInput.autocomplete = setupRequired ? 'new-password' : 'current-password';
  passInput.placeholder = setupRequired ? 'อย่างน้อย 8 ตัวอักษร' : 'รหัสผ่านของคุณ';
  passField.append(passLabel, passInput);

  const submitBtn = el('button', 'btn btn-primary', setupRequired ? 'สร้างบัญชีและเข้าใช้งาน' : 'เข้าสู่ระบบ');
  submitBtn.type = 'submit';
  submitBtn.style.width = '100%';
  submitBtn.style.minHeight = '46px';
  submitBtn.style.marginTop = '6px';

  const feedback = el('div', 'feedback');
  feedback.setAttribute('role', 'status');

  form.append(userField, passField, submitBtn, feedback);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    feedback.className = 'feedback';
    feedback.textContent = '';
    submitBtn.disabled = true;
    try {
      const endpoint = setupRequired ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const data = await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          username: userInput.value.trim(),
          password: passInput.value,
        }),
      });
      state.username = data.username;
      showToast(setupRequired ? 'ตั้งค่าแอดมินเรียบร้อยแล้ว' : 'เข้าสู่ระบบสำเร็จ');
      await loadAllAndRender();
    } catch (err) {
      feedback.className = 'feedback err';
      feedback.textContent = err.message;
    } finally {
      submitBtn.disabled = false;
    }
  });

  const backLink = el('a', 'auth-back', '← กลับไปหน้า Biolink');
  backLink.href = '/';

  card.append(brand, title, sub, form, backLink);
  screen.appendChild(card);
  appEl.replaceChildren(screen);
}

// ===== Data Loading & Shell =====
async function loadAllData() {
  const [dashboard, data] = await Promise.all([
    api('/api/admin/dashboard'),
    api('/api/admin/data'),
  ]);
  state.dashboard = dashboard;
  state.profile = data.profile;
  state.links = data.links;
  state.socials = data.socials;
  state.highlights = data.highlights;
  state.messages = data.messages;
}

async function loadAllAndRender() {
  await loadAllData();
  renderShell();
}

function renderShell() {
  const unreadCount = state.messages.filter((m) => !m.is_read).length;

  const shell = el('div', 'admin-shell');

  // Desktop sidebar
  const sidebar = el('aside', 'sidebar');
  const sbHeader = el('div', 'sidebar-header');
  const sbBrand = el('div');
  sbBrand.append(
    el('div', 'sidebar-title', 'Biolink Admin'),
    el('div', 'sidebar-sub', `@${state.username || 'admin'}`)
  );
  sbHeader.appendChild(sbBrand);

  const nav = el('nav', 'sidebar-nav');
  for (const item of NAV_ITEMS) {
    const btn = el('button', `nav-item${state.activeSection === item.id ? ' active' : ''}`);
    btn.type = 'button';
    btn.append(createIcon(item.icon), el('span', '', item.label));
    if (item.id === 'messages' && unreadCount > 0) {
      btn.appendChild(el('span', 'nav-badge', String(unreadCount)));
    }
    btn.addEventListener('click', () => {
      state.activeSection = item.id;
      renderShell();
    });
    nav.appendChild(btn);
  }

  const sbFooter = el('div', 'sidebar-footer');
  const viewSite = el('a', 'btn');
  viewSite.href = '/';
  viewSite.target = '_blank';
  viewSite.rel = 'noopener noreferrer';
  viewSite.append(createIcon('arrow-up-right'), el('span', '', 'ดูหน้า Biolink'));

  const logoutBtn = el('button', 'btn');
  logoutBtn.type = 'button';
  logoutBtn.append(createIcon('logout'), el('span', '', 'ออกจากระบบ'));
  logoutBtn.addEventListener('click', handleLogout);

  sbFooter.append(viewSite, logoutBtn);
  sidebar.append(sbHeader, nav, sbFooter);

  // Main area
  const main = el('main', 'admin-main');
  if (state.activeSection === 'overview') renderOverview(main);
  else if (state.activeSection === 'profile') renderProfileSection(main);
  else if (state.activeSection === 'links') renderLinksSection(main);
  else if (state.activeSection === 'socials') renderSocialsSection(main);
  else if (state.activeSection === 'highlights') renderHighlightsSection(main);
  else if (state.activeSection === 'messages') renderMessagesSection(main);
  else if (state.activeSection === 'settings') renderSettingsSection(main);

  // Mobile floating nav
  const mobileNav = el('nav', 'mobile-nav');
  mobileNav.setAttribute('aria-label', 'เมนูแอดมิน');
  for (const item of NAV_ITEMS) {
    const btn = el('button', `mobile-nav-btn${state.activeSection === item.id ? ' active' : ''}`);
    btn.type = 'button';
    btn.append(createIcon(item.icon), el('span', '', item.label));
    btn.addEventListener('click', () => {
      state.activeSection = item.id;
      renderShell();
    });
    mobileNav.appendChild(btn);
  }

  shell.append(sidebar, main, mobileNav);
  appEl.replaceChildren(shell);
}

async function handleLogout() {
  try {
    await api('/api/admin/auth/logout', { method: 'POST' });
  } catch {
    // ignore
  }
  showToast('ออกจากระบบแล้ว');
  renderAuthScreen(false);
}

function makePageHeader(title, desc, actions = []) {
  const header = el('div', 'page-header');
  const left = el('div');
  left.append(el('h1', 'page-title', title), el('p', 'page-desc', desc));
  const right = el('div', 'header-actions');
  actions.forEach((a) => right.appendChild(a));
  header.append(left, right);
  return header;
}

// ===== Section: Overview =====
function renderOverview(container) {
  const refreshBtn = el('button', 'btn', 'รีเฟรช');
  refreshBtn.type = 'button';
  refreshBtn.addEventListener('click', async () => {
    await loadAllAndRender();
    showToast('อัปเดตสถิติล่าสุดแล้ว');
  });

  const viewLink = el('a', 'btn btn-primary');
  viewLink.href = '/';
  viewLink.target = '_blank';
  viewLink.rel = 'noopener noreferrer';
  viewLink.append(createIcon('arrow-up-right'), el('span', '', 'เปิดหน้าบ้าน'));

  container.appendChild(
    makePageHeader('ภาพรวมระบบ', 'สถิติผู้เข้าชม ยอดคลิก และข้อความล่าสุดจากฐานข้อมูลจริง', [refreshBtn, viewLink])
  );

  const d = state.dashboard;
  const kpiGrid = el('div', 'kpi-grid');
  const kpis = [
    { label: 'เข้าชมหน้า Biolink', value: d.totals.pageViews.toLocaleString(), sub: 'สะสมทั้งหมด' },
    { label: 'ยอดคลิกรวม', value: d.totals.totalClicks.toLocaleString(), sub: `ลิงก์ ${d.totals.linkClicks} · โซเชียล ${d.totals.socialClicks}` },
    { label: 'อัตราการคลิก (CTR)', value: `${d.totals.ctr}%`, sub: `ลิงก์ที่เปิดอยู่ ${d.totals.activeLinks}/${d.totals.totalLinks}` },
    { label: 'ข้อความใหม่', value: String(d.totals.unreadMessages), sub: `ทั้งหมด ${d.totals.totalMessages} ข้อความ` },
  ];
  for (const k of kpis) {
    const card = el('div', 'kpi-card');
    card.append(el('div', 'kpi-label', k.label), el('div', 'kpi-value', k.value), el('div', 'kpi-sub', k.sub));
    kpiGrid.appendChild(card);
  }
  container.appendChild(kpiGrid);

  // 7-day bar chart
  const chartPanel = el('div', 'panel');
  const chartTitle = el('div', 'panel-title');
  chartTitle.appendChild(el('span', '', 'สถิติย้อนหลัง 7 วัน'));
  const legend = el('div', 'chart-legend');
  const lv = el('span', 'legend-item');
  lv.append(el('span', 'legend-dot views'), el('span', '', 'เข้าชม'));
  const lc = el('span', 'legend-item');
  lc.append(el('span', 'legend-dot clicks'), el('span', '', 'คลิก'));
  legend.append(lv, lc);
  chartTitle.appendChild(legend);
  chartPanel.appendChild(chartTitle);

  const maxVal = Math.max(1, ...d.series.flatMap((s) => [s.views, s.clicks]));
  const chartGrid = el('div', 'chart-grid');
  for (const s of d.series) {
    const col = el('div', 'chart-col');
    const bars = el('div', 'chart-bars');
    const vBar = el('div', 'bar views');
    vBar.style.height = `${Math.max(4, Math.round((s.views / maxVal) * 114))}px`;
    vBar.title = `เข้าชม ${s.views}`;
    const cBar = el('div', 'bar clicks');
    cBar.style.height = `${Math.max(4, Math.round((s.clicks / maxVal) * 114))}px`;
    cBar.title = `คลิก ${s.clicks}`;
    bars.append(vBar, cBar);
    col.append(bars, el('span', 'chart-day', formatShortDay(s.day)));
    chartGrid.appendChild(col);
  }
  chartPanel.appendChild(chartGrid);
  container.appendChild(chartPanel);

  // Top links table
  const topPanel = el('div', 'panel');
  topPanel.appendChild(el('div', 'panel-title', 'ลิงก์ยอดนิยม'));
  if (!d.topLinks.length) {
    topPanel.appendChild(el('div', 'empty-box', 'ยังไม่มีข้อมูลลิงก์'));
  } else {
    const wrap = el('div', 'table-wrap');
    const table = el('table', 'data-table');
    const thead = el('thead');
    const hr = el('tr');
    ['ชื่อลิงก์', 'หมวดหมู่', 'สถานะ', 'คลิก'].forEach((h) => hr.appendChild(el('th', '', h)));
    thead.appendChild(hr);
    const tbody = el('tbody');
    for (const l of d.topLinks) {
      const tr = el('tr');
      tr.append(
        el('td', '', l.title),
        el('td', '', l.category || '-'),
        (() => {
          const td = el('td');
          td.appendChild(el('span', `pill${l.is_active ? ' online' : ''}`, l.is_active ? 'แสดงอยู่' : 'ซ่อนอยู่'));
          return td;
        })(),
        el('td', '', String(l.clicks))
      );
      tbody.appendChild(tr);
    }
    table.append(thead, tbody);
    wrap.appendChild(table);
    topPanel.appendChild(wrap);
  }
  container.appendChild(topPanel);
}

// ===== Section: Profile =====
function renderProfileSection(container) {
  container.appendChild(
    makePageHeader('โปรไฟล์ & ข้อมูลติดต่อ', 'แก้ไขข้อมูลส่วนหัวของหน้า Biolink และข้อมูลติดต่อในแท็บติดต่อ')
  );

  const p = state.profile;
  const panel = el('div', 'panel');
  const form = el('form');

  // Avatar upload row
  const avatarField = el('div', 'field full');
  avatarField.appendChild(el('label', '', 'รูปโปรไฟล์'));
  const uploadRow = el('div', 'upload-row');
  const preview = el('div', 'avatar-preview');
  const updatePreview = (url) => {
    preview.replaceChildren();
    if (url) {
      const img = document.createElement('img');
      img.src = url;
      img.alt = 'ตัวอย่างรูปโปรไฟล์';
      preview.appendChild(img);
    } else {
      preview.appendChild(createIcon('image'));
    }
  };
  updatePreview(p.avatar_url);

  const avatarUrlInput = el('input', 'input');
  avatarUrlInput.name = 'avatar_url';
  avatarUrlInput.value = p.avatar_url || '';
  avatarUrlInput.placeholder = 'https://... หรือกดอัปโหลดรูปด้านข้าง';
  avatarUrlInput.style.flex = '1';
  avatarUrlInput.style.minWidth = '200px';
  avatarUrlInput.addEventListener('input', () => updatePreview(avatarUrlInput.value.trim()));

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
  fileInput.hidden = true;

  const uploadBtn = el('button', 'btn');
  uploadBtn.type = 'button';
  uploadBtn.append(createIcon('upload'), el('span', '', 'อัปโหลดรูป'));
  uploadBtn.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    uploadBtn.disabled = true;
    try {
      const url = await uploadImageFile(file);
      avatarUrlInput.value = url;
      updatePreview(url);
      showToast('อัปโหลดรูปโปรไฟล์สำเร็จ (อย่าลืมกดบันทึก)');
    } catch (err) {
      showToast(err.message);
    } finally {
      uploadBtn.disabled = false;
      fileInput.value = '';
    }
  });

  uploadRow.append(preview, avatarUrlInput, uploadBtn, fileInput);
  avatarField.appendChild(uploadRow);

  const grid = el('div', 'form-grid');
  grid.appendChild(avatarField);

  const fields = [
    { name: 'display_name', label: 'ชื่อแสดงผล *', value: p.display_name, required: true },
    { name: 'handle', label: 'Handle / ชื่อรอง', value: p.handle, placeholder: '@yourname' },
    { name: 'bio', label: 'คำอธิบายสั้น (Bio)', value: p.bio, type: 'textarea', full: true },
    { name: 'status_text', label: 'ข้อความสถานะ', value: p.status_text, placeholder: 'เช่น พร้อมรับงานใหม่' },
    { name: 'seo_title', label: 'ชื่อแท็บเบราว์เซอร์ (SEO Title)', value: p.seo_title },
    { name: 'contact_email', label: 'อีเมลติดต่อ', value: p.contact_email, type: 'email' },
    { name: 'contact_line', label: 'LINE ID / OA', value: p.contact_line },
    { name: 'contact_phone', label: 'เบอร์โทรศัพท์', value: p.contact_phone },
    { name: 'contact_location', label: 'สถานที่ / ที่ตั้ง', value: p.contact_location },
    { name: 'footer_text', label: 'ข้อความ Footer', value: p.footer_text, full: true },
  ];

  for (const f of fields) {
    const wrap = el('div', `field${f.full ? ' full' : ''}`);
    const label = el('label', '', f.label);
    label.htmlFor = `pf-${f.name}`;
    let input;
    if (f.type === 'textarea') {
      input = el('textarea', 'textarea');
    } else {
      input = el('input', 'input');
      input.type = f.type || 'text';
    }
    input.id = `pf-${f.name}`;
    input.name = f.name;
    input.value = f.value || '';
    if (f.placeholder) input.placeholder = f.placeholder;
    if (f.required) input.required = true;
    wrap.append(label, input);
    grid.appendChild(wrap);
  }

  const toggleStatus = el('label', 'switch-row');
  const statusCb = document.createElement('input');
  statusCb.type = 'checkbox';
  statusCb.name = 'status_active';
  statusCb.checked = Boolean(p.status_active);
  toggleStatus.append(statusCb, el('span', '', 'แสดงจุดและป้ายสถานะออนไลน์'));

  const toggleVerified = el('label', 'switch-row');
  const verifiedCb = document.createElement('input');
  verifiedCb.type = 'checkbox';
  verifiedCb.name = 'verified';
  verifiedCb.checked = Boolean(p.verified);
  toggleVerified.append(verifiedCb, el('span', '', 'แสดงเครื่องหมายยืนยันตัวตน'));

  grid.append(toggleStatus, toggleVerified);

  const saveBtn = el('button', 'btn btn-primary', 'บันทึกโปรไฟล์');
  saveBtn.type = 'submit';
  saveBtn.style.marginTop = '8px';

  const feedback = el('div', 'feedback');
  form.append(grid, saveBtn, feedback);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    feedback.className = 'feedback';
    feedback.textContent = '';
    saveBtn.disabled = true;
    try {
      const fd = new FormData(form);
      const payload = {
        display_name: fd.get('display_name'),
        handle: fd.get('handle'),
        bio: fd.get('bio'),
        avatar_url: fd.get('avatar_url'),
        status_text: fd.get('status_text'),
        status_active: statusCb.checked,
        verified: verifiedCb.checked,
        seo_title: fd.get('seo_title'),
        footer_text: fd.get('footer_text'),
        contact_email: fd.get('contact_email'),
        contact_phone: fd.get('contact_phone'),
        contact_line: fd.get('contact_line'),
        contact_location: fd.get('contact_location'),
      };
      const res = await api('/api/admin/profile', { method: 'PUT', body: JSON.stringify(payload) });
      state.profile = res.profile;
      feedback.className = 'feedback ok';
      feedback.textContent = 'บันทึกเรียบร้อยแล้ว';
      showToast('บันทึกข้อมูลโปรไฟล์แล้ว');
    } catch (err) {
      feedback.className = 'feedback err';
      feedback.textContent = err.message;
    } finally {
      saveBtn.disabled = false;
    }
  });

  panel.appendChild(form);
  container.appendChild(panel);
}

// ===== Shared Reorder Helper =====
async function moveItem(kind, items, idx, dir) {
  const target = idx + dir;
  if (target < 0 || target >= items.length) return;
  const copy = [...items];
  const [moved] = copy.splice(idx, 1);
  copy.splice(target, 0, moved);
  const ids = copy.map((i) => i.id);
  await api(`/api/admin/${kind}/reorder`, {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
  await loadAllAndRender();
  showToast('บันทึกลำดับใหม่แล้ว');
}

// ===== Section: Links =====
function openLinkModal(existing = null) {
  const form = el('form');

  const mkField = (labelText, name, type = 'text', val = '', placeholder = '', required = false) => {
    const f = el('div', 'field');
    f.appendChild(el('label', '', labelText));
    const input = el('input', 'input');
    input.name = name;
    input.type = type;
    input.value = val || '';
    input.placeholder = placeholder;
    if (required) input.required = true;
    f.appendChild(input);
    return f;
  };

  const iconField = el('div', 'field');
  iconField.appendChild(el('label', '', 'ไอคอน'));
  const iconSelect = el('select', 'select');
  iconSelect.name = 'icon';
  for (const opt of LINK_ICON_OPTIONS) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    if ((existing?.icon || 'link') === opt.value) o.selected = true;
    iconSelect.appendChild(o);
  }
  iconField.appendChild(iconSelect);

  const featuredLabel = el('label', 'switch-row');
  const featuredCb = document.createElement('input');
  featuredCb.type = 'checkbox';
  featuredCb.checked = Boolean(existing?.is_featured);
  featuredLabel.append(featuredCb, el('span', '', 'เน้นเป็นลิงก์เด่น (พื้นหลังสีขาวด้านบนสุด)'));

  const activeLabel = el('label', 'switch-row');
  const activeCb = document.createElement('input');
  activeCb.type = 'checkbox';
  activeCb.checked = existing ? Boolean(existing.is_active) : true;
  activeLabel.append(activeCb, el('span', '', 'เปิดแสดงผลบนหน้า Biolink'));

  const feedback = el('div', 'feedback');
  const footer = el('div', 'modal-footer');
  const cancelBtn = el('button', 'btn', 'ยกเลิก');
  cancelBtn.type = 'button';
  cancelBtn.addEventListener('click', closeModal);
  const saveBtn = el('button', 'btn btn-primary', existing ? 'บันทึกการแก้ไข' : 'เพิ่มลิงก์');
  saveBtn.type = 'submit';
  footer.append(cancelBtn, saveBtn);

  form.append(
    mkField('ชื่อลิงก์ *', 'title', 'text', existing?.title, 'เช่น ชมพอร์ตโฟลิโอ', true),
    mkField('คำอธิบายรอง', 'subtitle', 'text', existing?.subtitle, 'รายละเอียดสั้น ๆ'),
    mkField('ปลายทาง URL *', 'url', 'url', existing?.url, 'https://example.com', true),
    mkField('หมวดหมู่', 'category', 'text', existing?.category, 'เช่น แนะนำ, ติดต่องาน'),
    iconField,
    featuredLabel,
    activeLabel,
    feedback,
    footer
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    saveBtn.disabled = true;
    feedback.textContent = '';
    try {
      const fd = new FormData(form);
      const payload = {
        title: fd.get('title'),
        subtitle: fd.get('subtitle'),
        url: fd.get('url'),
        category: fd.get('category'),
        icon: fd.get('icon'),
        is_featured: featuredCb.checked,
        is_active: activeCb.checked,
      };
      if (existing) {
        await api(`/api/admin/links/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await api('/api/admin/links', { method: 'POST', body: JSON.stringify(payload) });
      }
      closeModal();
      await loadAllAndRender();
      showToast(existing ? 'แก้ไขลิงก์แล้ว' : 'เพิ่มลิงก์ใหม่แล้ว');
    } catch (err) {
      feedback.className = 'feedback err';
      feedback.textContent = err.message;
    } finally {
      saveBtn.disabled = false;
    }
  });

  openModal(existing ? 'แก้ไขลิงก์' : 'เพิ่มลิงก์ใหม่', form);
}

function renderLinksSection(container) {
  const addBtn = el('button', 'btn btn-primary');
  addBtn.type = 'button';
  addBtn.append(createIcon('plus'), el('span', '', 'เพิ่มลิงก์'));
  addBtn.addEventListener('click', () => openLinkModal(null));

  container.appendChild(
    makePageHeader('จัดการลิงก์', 'เพิ่ม แก้ไข จัดลำดับ เปิด-ปิดการแสดงผล และดูยอดคลิกรายลิงก์', [addBtn])
  );

  const panel = el('div', 'panel');
  if (!state.links.length) {
    panel.appendChild(el('div', 'empty-box', 'ยังไม่มีลิงก์ กด "เพิ่มลิงก์" เพื่อเริ่มต้น'));
    container.appendChild(panel);
    return;
  }

  const list = el('div', 'item-list');
  state.links.forEach((link, idx) => {
    const row = el('div', `item-row${link.is_active ? '' : ' inactive'}`);
    const iconBox = el('div', 'item-icon');
    iconBox.appendChild(createIcon(link.icon || 'link'));

    const info = el('div', 'item-info');
    const titleRow = el('div', 'item-title');
    titleRow.appendChild(el('span', '', link.title));
    if (link.is_featured) titleRow.appendChild(el('span', 'pill featured', 'เด่น'));
    if (link.category) titleRow.appendChild(el('span', 'pill', link.category));
    if (!link.is_active) titleRow.appendChild(el('span', 'pill', 'ซ่อนอยู่'));
    info.append(titleRow, el('div', 'item-meta', `${link.url} · ${link.clicks} คลิก`));

    const actions = el('div', 'item-actions');
    const upBtn = el('button', 'btn btn-icon');
    upBtn.title = 'เลื่อนขึ้น';
    upBtn.disabled = idx === 0;
    upBtn.appendChild(createIcon('arrow-up'));
    upBtn.addEventListener('click', () => moveItem('links', state.links, idx, -1));

    const downBtn = el('button', 'btn btn-icon');
    downBtn.title = 'เลื่อนลง';
    downBtn.disabled = idx === state.links.length - 1;
    downBtn.appendChild(createIcon('arrow-down'));
    downBtn.addEventListener('click', () => moveItem('links', state.links, idx, 1));

    const editBtn = el('button', 'btn btn-icon');
    editBtn.title = 'แก้ไข';
    editBtn.appendChild(createIcon('edit'));
    editBtn.addEventListener('click', () => openLinkModal(link));

    const delBtn = el('button', 'btn btn-danger btn-icon');
    delBtn.title = 'ลบ';
    delBtn.appendChild(createIcon('trash'));
    delBtn.addEventListener('click', async () => {
      if (!confirm(`ต้องการลบลิงก์ "${link.title}" ใช่ไหม?`)) return;
      await api(`/api/admin/links/${link.id}`, { method: 'DELETE' });
      await loadAllAndRender();
      showToast('ลบลิงก์แล้ว');
    });

    actions.append(upBtn, downBtn, editBtn, delBtn);
    row.append(iconBox, info, actions);
    list.appendChild(row);
  });

  panel.appendChild(list);
  container.appendChild(panel);
}

// ===== Section: Socials =====
function openSocialModal(existing = null) {
  const form = el('form');

  const pField = el('div', 'field');
  pField.appendChild(el('label', '', 'แพลตฟอร์ม'));
  const select = el('select', 'select');
  select.name = 'platform';
  for (const opt of SOCIAL_PLATFORM_OPTIONS) {
    const o = document.createElement('option');
    o.value = opt.value;
    o.textContent = opt.label;
    if ((existing?.platform || 'instagram') === opt.value) o.selected = true;
    select.appendChild(o);
  }
  pField.appendChild(select);

  const lField = el('div', 'field');
  lField.appendChild(el('label', '', 'ชื่อที่แสดง (aria/tooltip)'));
  const lInput = el('input', 'input');
  lInput.name = 'label';
  lInput.value = existing?.label || '';
  lInput.placeholder = 'เช่น Instagram';
  lField.appendChild(lInput);

  const uField = el('div', 'field');
  uField.appendChild(el('label', '', 'URL หรือ mailto: *'));
  const uInput = el('input', 'input');
  uInput.name = 'url';
  uInput.required = true;
  uInput.value = existing?.url || '';
  uInput.placeholder = 'https://instagram.com/yourname';
  uField.appendChild(uInput);

  const activeLabel = el('label', 'switch-row');
  const activeCb = document.createElement('input');
  activeCb.type = 'checkbox';
  activeCb.checked = existing ? Boolean(existing.is_active) : true;
  activeLabel.append(activeCb, el('span', '', 'เปิดแสดงผล'));

  const feedback = el('div', 'feedback');
  const footer = el('div', 'modal-footer');
  const cancelBtn = el('button', 'btn', 'ยกเลิก');
  cancelBtn.type = 'button';
  cancelBtn.addEventListener('click', closeModal);
  const saveBtn = el('button', 'btn btn-primary', existing ? 'บันทึก' : 'เพิ่มโซเชียล');
  saveBtn.type = 'submit';
  footer.append(cancelBtn, saveBtn);

  form.append(pField, lField, uField, activeLabel, feedback, footer);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    saveBtn.disabled = true;
    try {
      const fd = new FormData(form);
      const payload = {
        platform: fd.get('platform'),
        label: fd.get('label'),
        url: fd.get('url'),
        is_active: activeCb.checked,
      };
      if (existing) {
        await api(`/api/admin/socials/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await api('/api/admin/socials', { method: 'POST', body: JSON.stringify(payload) });
      }
      closeModal();
      await loadAllAndRender();
      showToast('บันทึกโซเชียลเรียบร้อยแล้ว');
    } catch (err) {
      feedback.className = 'feedback err';
      feedback.textContent = err.message;
    } finally {
      saveBtn.disabled = false;
    }
  });

  openModal(existing ? 'แก้ไขโซเชียล' : 'เพิ่มโซเชียล', form);
}

function renderSocialsSection(container) {
  const addBtn = el('button', 'btn btn-primary');
  addBtn.type = 'button';
  addBtn.append(createIcon('plus'), el('span', '', 'เพิ่มโซเชียล'));
  addBtn.addEventListener('click', () => openSocialModal(null));

  container.appendChild(makePageHeader('ไอคอนโซเชียล', 'แถวไอคอนกลมใต้โปรไฟล์บนหน้า Biolink', [addBtn]));

  const panel = el('div', 'panel');
  if (!state.socials.length) {
    panel.appendChild(el('div', 'empty-box', 'ยังไม่มีรายการโซเชียล'));
    container.appendChild(panel);
    return;
  }

  const list = el('div', 'item-list');
  state.socials.forEach((s, idx) => {
    const row = el('div', `item-row${s.is_active ? '' : ' inactive'}`);
    const iconBox = el('div', 'item-icon');
    iconBox.appendChild(createIcon(s.platform));

    const info = el('div', 'item-info');
    const tr = el('div', 'item-title');
    tr.appendChild(el('span', '', s.label || s.platform));
    if (!s.is_active) tr.appendChild(el('span', 'pill', 'ซ่อนอยู่'));
    info.append(tr, el('div', 'item-meta', `${s.url} · ${s.clicks} คลิก`));

    const actions = el('div', 'item-actions');
    const up = el('button', 'btn btn-icon');
    up.disabled = idx === 0;
    up.appendChild(createIcon('arrow-up'));
    up.addEventListener('click', () => moveItem('socials', state.socials, idx, -1));

    const down = el('button', 'btn btn-icon');
    down.disabled = idx === state.socials.length - 1;
    down.appendChild(createIcon('arrow-down'));
    down.addEventListener('click', () => moveItem('socials', state.socials, idx, 1));

    const edit = el('button', 'btn btn-icon');
    edit.appendChild(createIcon('edit'));
    edit.addEventListener('click', () => openSocialModal(s));

    const del = el('button', 'btn btn-danger btn-icon');
    del.appendChild(createIcon('trash'));
    del.addEventListener('click', async () => {
      if (!confirm(`ต้องการลบโซเชียล "${s.label}" ใช่ไหม?`)) return;
      await api(`/api/admin/socials/${s.id}`, { method: 'DELETE' });
      await loadAllAndRender();
      showToast('ลบโซเชียลแล้ว');
    });

    actions.append(up, down, edit, del);
    row.append(iconBox, info, actions);
    list.appendChild(row);
  });

  panel.appendChild(list);
  container.appendChild(panel);
}

// ===== Section: Highlights =====
function openHighlightModal(existing = null) {
  const form = el('form');

  const mkField = (labelText, name, val = '', isTextarea = false, required = false, placeholder = '') => {
    const f = el('div', 'field');
    f.appendChild(el('label', '', labelText));
    const input = isTextarea ? el('textarea', 'textarea') : el('input', 'input');
    input.name = name;
    input.value = val || '';
    input.placeholder = placeholder;
    if (required) input.required = true;
    f.appendChild(input);
    return f;
  };

  // Image upload field
  const imgField = el('div', 'field');
  imgField.appendChild(el('label', '', 'รูปปก (ไม่บังคับ)'));
  const imgRow = el('div', 'upload-row');
  const imgInput = el('input', 'input');
  imgInput.name = 'image_url';
  imgInput.value = existing?.image_url || '';
  imgInput.placeholder = 'https://... หรือกดอัปโหลดรูป';
  imgInput.style.flex = '1';

  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
  fileInput.hidden = true;

  const uploadBtn = el('button', 'btn');
  uploadBtn.type = 'button';
  uploadBtn.append(createIcon('upload'), el('span', '', 'อัปโหลด'));
  uploadBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    uploadBtn.disabled = true;
    try {
      const url = await uploadImageFile(file);
      imgInput.value = url;
      showToast('อัปโหลดรูปภาพแล้ว');
    } catch (err) {
      showToast(err.message);
    } finally {
      uploadBtn.disabled = false;
      fileInput.value = '';
    }
  });
  imgRow.append(imgInput, uploadBtn, fileInput);
  imgField.appendChild(imgRow);

  const activeLabel = el('label', 'switch-row');
  const activeCb = document.createElement('input');
  activeCb.type = 'checkbox';
  activeCb.checked = existing ? Boolean(existing.is_active) : true;
  activeLabel.append(activeCb, el('span', '', 'เปิดแสดงผลในแท็บไฮไลต์'));

  const feedback = el('div', 'feedback');
  const footer = el('div', 'modal-footer');
  const cancelBtn = el('button', 'btn', 'ยกเลิก');
  cancelBtn.type = 'button';
  cancelBtn.addEventListener('click', closeModal);
  const saveBtn = el('button', 'btn btn-primary', existing ? 'บันทึก' : 'เพิ่มไฮไลต์');
  saveBtn.type = 'submit';
  footer.append(cancelBtn, saveBtn);

  form.append(
    mkField('ชื่อไฮไลต์ *', 'title', existing?.title, false, true, 'เช่น Redesign E-Commerce'),
    mkField('แท็ก', 'tag', existing?.tag, false, false, 'เช่น UI/UX · WEB'),
    mkField('รายละเอียดย่อ', 'summary', existing?.summary, true, false),
    imgField,
    mkField('ลิงก์ปลายทาง (ไม่บังคับ)', 'url', existing?.url, false, false, 'https://example.com'),
    activeLabel,
    feedback,
    footer
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    saveBtn.disabled = true;
    try {
      const fd = new FormData(form);
      const payload = {
        title: fd.get('title'),
        tag: fd.get('tag'),
        summary: fd.get('summary'),
        image_url: fd.get('image_url'),
        url: fd.get('url'),
        is_active: activeCb.checked,
      };
      if (existing) {
        await api(`/api/admin/highlights/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await api('/api/admin/highlights', { method: 'POST', body: JSON.stringify(payload) });
      }
      closeModal();
      await loadAllAndRender();
      showToast('บันทึกไฮไลต์แล้ว');
    } catch (err) {
      feedback.className = 'feedback err';
      feedback.textContent = err.message;
    } finally {
      saveBtn.disabled = false;
    }
  });

  openModal(existing ? 'แก้ไขไฮไลต์' : 'เพิ่มไฮไลต์ใหม่', form);
}

function renderHighlightsSection(container) {
  const addBtn = el('button', 'btn btn-primary');
  addBtn.type = 'button';
  addBtn.append(createIcon('plus'), el('span', '', 'เพิ่มไฮไลต์'));
  addBtn.addEventListener('click', () => openHighlightModal(null));

  container.appendChild(makePageHeader('ผลงาน & ไฮไลต์', 'จัดการการ์ดแนะนำที่แสดงอยู่ในแท็บที่ 2 ของ Floating Tab Bar', [addBtn]));

  const panel = el('div', 'panel');
  if (!state.highlights.length) {
    panel.appendChild(el('div', 'empty-box', 'ยังไม่มีรายการไฮไลต์'));
    container.appendChild(panel);
    return;
  }

  const list = el('div', 'item-list');
  state.highlights.forEach((h, idx) => {
    const row = el('div', `item-row${h.is_active ? '' : ' inactive'}`);
    if (h.image_url) {
      const img = document.createElement('img');
      img.className = 'item-thumb';
      img.src = h.image_url;
      img.alt = h.title;
      row.appendChild(img);
    } else {
      const ph = el('div', 'item-icon');
      ph.appendChild(createIcon('image'));
      row.appendChild(ph);
    }

    const info = el('div', 'item-info');
    const tr = el('div', 'item-title');
    tr.appendChild(el('span', '', h.title));
    if (h.tag) tr.appendChild(el('span', 'pill', h.tag));
    if (!h.is_active) tr.appendChild(el('span', 'pill', 'ซ่อนอยู่'));
    info.append(tr, el('div', 'item-meta', `${h.clicks} คลิก${h.url ? ` · ${h.url}` : ''}`));

    const actions = el('div', 'item-actions');
    const up = el('button', 'btn btn-icon');
    up.disabled = idx === 0;
    up.appendChild(createIcon('arrow-up'));
    up.addEventListener('click', () => moveItem('highlights', state.highlights, idx, -1));

    const down = el('button', 'btn btn-icon');
    down.disabled = idx === state.highlights.length - 1;
    down.appendChild(createIcon('arrow-down'));
    down.addEventListener('click', () => moveItem('highlights', state.highlights, idx, 1));

    const edit = el('button', 'btn btn-icon');
    edit.appendChild(createIcon('edit'));
    edit.addEventListener('click', () => openHighlightModal(h));

    const del = el('button', 'btn btn-danger btn-icon');
    del.appendChild(createIcon('trash'));
    del.addEventListener('click', async () => {
      if (!confirm(`ต้องการลบไฮไลต์ "${h.title}" ใช่ไหม?`)) return;
      await api(`/api/admin/highlights/${h.id}`, { method: 'DELETE' });
      await loadAllAndRender();
      showToast('ลบไฮไลต์แล้ว');
    });

    actions.append(up, down, edit, del);
    row.append(info, actions);
    list.appendChild(row);
  });

  panel.appendChild(list);
  container.appendChild(panel);
}

// ===== Section: Messages =====
function renderMessagesSection(container) {
  container.appendChild(makePageHeader('กล่องข้อความติดต่อ', 'ข้อความที่ผู้เข้าชมส่งมาจากแท็บติดต่อบนหน้า Biolink'));

  const panel = el('div', 'panel');
  if (!state.messages.length) {
    panel.appendChild(el('div', 'empty-box', 'ยังไม่มีข้อความเข้ามาในขณะนี้'));
    container.appendChild(panel);
    return;
  }

  const list = el('div', 'item-list');
  for (const m of state.messages) {
    const card = el('div', `msg-card${m.is_read ? '' : ' unread'}`);
    const header = el('div', 'msg-header');
    const left = el('div', 'item-title');
    left.appendChild(el('span', '', m.sender_name));
    if (!m.is_read) left.appendChild(el('span', 'pill featured', 'ใหม่'));
    header.append(left, el('span', 'item-meta', formatDate(m.created_at)));

    const contactLine = el('div', 'item-meta', `ช่องทางติดต่อ: ${m.sender_contact}`);
    const body = el('div', 'msg-body', m.body);

    const actions = el('div', 'item-actions');
    const toggleRead = el('button', 'btn', m.is_read ? 'ทำเครื่องหมายว่ายังไม่อ่าน' : 'ทำเครื่องหมายว่าอ่านแล้ว');
    toggleRead.addEventListener('click', async () => {
      await api(`/api/admin/messages/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_read: !m.is_read }),
      });
      await loadAllAndRender();
    });

    const del = el('button', 'btn btn-danger', 'ลบข้อความ');
    del.addEventListener('click', async () => {
      if (!confirm('ต้องการลบข้อความนี้ใช่ไหม?')) return;
      await api(`/api/admin/messages/${m.id}`, { method: 'DELETE' });
      await loadAllAndRender();
      showToast('ลบข้อความแล้ว');
    });

    actions.append(toggleRead, del);
    card.append(header, contactLine, body, actions);
    list.appendChild(card);
  }
  panel.appendChild(list);
  container.appendChild(panel);
}

// ===== Section: Settings =====
function renderSettingsSection(container) {
  container.appendChild(makePageHeader('ความปลอดภัย & สำรองข้อมูล', 'เปลี่ยนรหัสผ่านแอดมินและส่งออกไฟล์สำรองฐานข้อมูล'));

  // Change password
  const pwPanel = el('div', 'panel');
  pwPanel.appendChild(el('div', 'panel-title', 'เปลี่ยนรหัสผ่านผู้ดูแล'));
  const form = el('form');

  const mkPw = (labelText, name, placeholder) => {
    const f = el('div', 'field');
    f.appendChild(el('label', '', labelText));
    const input = el('input', 'input');
    input.type = 'password';
    input.name = name;
    input.required = true;
    input.placeholder = placeholder;
    f.appendChild(input);
    return f;
  };

  const feedback = el('div', 'feedback');
  const saveBtn = el('button', 'btn btn-primary', 'อัปเดตรหัสผ่าน');
  saveBtn.type = 'submit';

  form.append(
    mkPw('รหัสผ่านปัจจุบัน', 'current_password', 'กรอกรหัสผ่านเดิม'),
    mkPw('รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)', 'new_password', 'รหัสผ่านใหม่'),
    saveBtn,
    feedback
  );

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    feedback.className = 'feedback';
    feedback.textContent = '';
    saveBtn.disabled = true;
    try {
      const fd = new FormData(form);
      await api('/api/admin/auth/password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: fd.get('current_password'),
          new_password: fd.get('new_password'),
        }),
      });
      form.reset();
      feedback.className = 'feedback ok';
      feedback.textContent = 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว (Session เครื่องอื่นถูกออกจากระบบแล้ว)';
      showToast('เปลี่ยนรหัสผ่านสำเร็จ');
    } catch (err) {
      feedback.className = 'feedback err';
      feedback.textContent = err.message;
    } finally {
      saveBtn.disabled = false;
    }
  });

  pwPanel.appendChild(form);
  container.appendChild(pwPanel);

  // Backup Export
  const bkPanel = el('div', 'panel');
  bkPanel.appendChild(el('div', 'panel-title', 'สำรองข้อมูล (JSON Backup)'));
  bkPanel.appendChild(
    el('p', 'page-desc', 'ดาวน์โหลดข้อมูลโปรไฟล์ ลิงก์ โซเชียล ไฮไลต์ ข้อความ และสถิติทั้งหมดเก็บไว้เป็นไฟล์ JSON')
  );
  const expRow = el('div', 'header-actions');
  expRow.style.marginTop = '14px';
  const expBtn = el('a', 'btn');
  expBtn.href = '/api/admin/export';
  expBtn.append(createIcon('download'), el('span', '', 'ดาวน์โหลดไฟล์สำรองข้อมูล'));

  const outBtn = el('button', 'btn btn-danger');
  outBtn.type = 'button';
  outBtn.append(createIcon('logout'), el('span', '', 'ออกจากระบบ'));
  outBtn.addEventListener('click', handleLogout);

  expRow.append(expBtn, outBtn);
  bkPanel.appendChild(expRow);
  container.appendChild(bkPanel);
}

// ===== Bootstrap =====
async function init() {
  try {
    const status = await api('/api/admin/auth/status');
    if (status.setupRequired) {
      renderAuthScreen(true);
      return;
    }
    if (!status.authenticated) {
      renderAuthScreen(false);
      return;
    }
    state.username = status.username;
    await loadAllAndRender();
  } catch (err) {
    appEl.replaceChildren(
      el('div', 'auth-screen')
    );
    const card = el('div', 'auth-card');
    card.append(el('h1', 'auth-title', 'เกิดข้อผิดพลาด'), el('p', 'auth-subtitle', err.message));
    appEl.firstChild.appendChild(card);
  }
}

init();
