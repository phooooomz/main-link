# Minimalist Dark Biolink & Admin Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a minimalist dark gray/black biolink page with Kanit typography, floating tab bar, and a real Node.js 24 + SQLite admin backend with zero external runtime dependencies.

**Architecture:** Single Node.js HTTP server serving static assets (`/`, `/admin`, `/css/*`, `/js/*`, `/uploads/*`) and JSON REST APIs backed by `node:sqlite`. Authentication uses `crypto.scrypt` password hashes and SHA-256-hashed random session tokens stored in SQLite and transmitted via `HttpOnly` cookies.

**Tech Stack:** Node.js v24 (`node:http`, `node:sqlite`, `node:crypto`, `node:fs`, `node:path`, `node:test`), HTML5, CSS3 custom properties, Vanilla ES modules, Kanit Google Font.

**Spec:** `docs/superpowers/specs/2026-12-27-minimal-biolink-design.md`

## Global Constraints
- Zero third-party runtime npm dependencies.
- Minimum contrast 4.5:1 on dark backgrounds (`#09090B`, `#111114`).
- Kanit font loaded for both Thai and Latin UI text.
- No hardcoded weak admin passwords; first-run setup flow + optional `ADMIN_PASSWORD` env var + `scripts/reset-admin.js`.
- Block unsafe URL schemes (`javascript:`, `data:`, `vbscript:`) and escape all rendered user text.

## Review Focus
1. Malicious URLs like `javascript:alert(1)` saved into links/socials/highlights or avatar — must be rejected with `400`.
2. Calling any `/api/admin/*` mutation without a valid session cookie — must return `401`.
3. Calling `/api/admin/auth/setup` after an admin already exists — must return `409`.
4. Uploading a fake `.png` containing plain text/HTML — must fail magic-byte validation with `400`.
5. Path traversal requests like `/../../etc/passwd` or `/uploads/../biolink.db` — must return `400`/`403`/`404`.

---

### Task 1: Project Setup, Validation & Auth Core
- Create: `package.json`, `.env.example`, `.gitignore`, `server/config.js`, `server/validation.js`, `server/auth.js`
- Test: `tests/validation.test.js`, `tests/auth.test.js`
- [x] Write validation helpers (safe URL, string truncation, image magic-byte detection, contact email/fields).
- [x] Write auth helpers (scrypt hash/verify, cookie parsing/serialization, session DB helpers, IP rate limiter).
- [x] Run `node --test tests/validation.test.js tests/auth.test.js`.

### Task 2: SQLite Database Layer & Seed Data
- Create: `server/db.js`, `scripts/reset-admin.js`
- [x] Initialize SQLite schema (`WAL` mode, foreign keys on) for `admins`, `sessions`, `profile`, `links`, `socials`, `highlights`, `messages`, `analytics_events`.
- [x] Seed realistic Thai/minimalist demo profile, links, socials, and highlights on first run (only when empty).
- [x] Support optional `ADMIN_USERNAME` + `ADMIN_PASSWORD` env seeding when no admin exists.

### Task 3: HTTP Server, Static Serving, REST API & Integration Tests
- Create: `server/static.js`, `server/api.js`, `server/index.js`
- Test: `tests/api.test.js`
- [x] Implement static file server with MIME map, security headers, traversal guard, and safe upload serving.
- [x] Implement all public, redirect tracking, auth, CRUD, reorder, analytics, upload, and export API endpoints.
- [x] Verify end-to-end with `node --test`.

### Task 4: Design System & Public Biolink UI
- Create: `public/css/tokens.css`, `public/css/biolink.css`, `public/js/icons.js`, `public/js/biolink.js`, `public/index.html`
- [x] Minimalist dark gray/black theme with Kanit font, crisp vector SVG icons, floating frosted-glass tab bar (`หน้าหลัก`, `ไฮไลต์`, `ติดต่อ`), smooth transitions obeying `prefers-reduced-motion`.
- [x] Profile card, status dot, social icon row, featured link card, grouped links, highlights grid, contact copy actions + working message form + toast notifications.

### Task 5: Admin Dashboard UI (`/admin`)
- Create: `public/css/admin.css`, `public/js/admin.js`, `public/admin.html`
- [x] First-run setup form & login form.
- [x] Dashboard overview with KPI cards, 7-day SVG/CSS bar chart, top links table.
- [x] Full CRUD + reorder + toggle + image upload for Profile, Links, Socials, Highlights, Contact & Inbox, Security Settings & JSON Backup Export.

### Task 6: Final Verification
- [x] Run full test suite (`npm test`).
- [x] Start server briefly on a test port, verify `/`, `/admin`, `/api/public/biolink`, `/api/admin/auth/status`, and clean HTTP headers via `curl`, then stop the temporary server.
- [x] Check project cleanliness and report honest results.
