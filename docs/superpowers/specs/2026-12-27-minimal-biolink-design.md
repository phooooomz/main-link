# Minimalist Dark Biolink & Admin Backend — Design Spec

## Intent
A sleek, minimalist dark gray/black biolink web app using the **Kanit** font and a **floating bottom tab bar**, backed by a real, persistent **Node.js + SQLite** admin system so the owner can manage everything live without editing code.

## Goals
- Deliver a high-contrast, monochrome dark biolink page (`/`) with Kanit typography (Thai + Latin), frosted-glass floating tab bar (Links / Highlights / Contact), social row, click tracking, copy-to-clipboard actions, and a working contact form.
- Deliver a real, authenticated admin backend (`/admin`) with first-run setup (no hardcoded weak password), session persistence in SQLite, profile editing, avatar/image upload, link/social/highlight CRUD + reordering + visibility toggles, contact inbox, basic 7-day analytics chart, password change, and JSON backup export.
- Run immediately on Node.js 24 (`node:sqlite`, zero external runtime dependencies) on Termux/Linux/macOS/Windows and deploy cleanly to any VPS or PaaS.

## Non-Goals
- Multi-tenant SaaS user registration (single-owner/brand biolink).
- Third-party payment processing or email SMTP relay (messages are stored in the admin inbox).

## Anti-Goals
- Storing admin edits only in `localStorage`.
- Hardcoding weak default passwords in source code.
- Accepting unvalidated `javascript:` URLs or rendering unescaped user input.
- Heavy frontend build toolchains or native npm addons that fail on Termux.

## Constraints
- Runtime: Node.js `>= 22.5` (tested on `v24.24.0` with built-in `node:sqlite`).
- Zero third-party runtime dependencies (uses built-in `node:http`, `node:sqlite`, `node:crypto`, `node:fs`, `node:path`, `node:test`).
- Typography: Google Font `Kanit` (weights 300–700) with Thai-friendly system fallback.
- Accessibility: text contrast ≥ 4.5:1 on dark surfaces, ≥ 44px touch targets, visible keyboard focus, `prefers-reduced-motion` support, floating tab bar never obscures scrolled content.

## Approaches Considered
1. **Node.js 24 + built-in `node:sqlite` + Vanilla ES Modules (Selected)** — Zero compile issues on Termux, real ACID database file (`data/biolink.db`), real auth/sessions/uploads, single-command `npm start`.
2. **External Cloud Backend (Supabase/Firebase)** — Rejected because it requires external account creation, API keys, and manual RLS setup before it runs.
3. **Static Frontend + `localStorage`** — Rejected because edits are not shared across visitors or persisted server-side.

## Visual Direction
- Surface palette: `#09090B` (canvas), `#111114` (cards), `#18181B` (inputs/subtle), `rgba(17, 17, 20, 0.78)` with blur (floating tab bar).
- Borders: `rgba(255,255,255,0.08)` default, `rgba(255,255,255,0.16)` hover/strong.
- Text: `#FAFAFA` primary, `#A1A1AA` secondary (~7.3:1), `#84848E` muted (~5.1:1).
- Accent: `#F4F4F5` monochrome active pill (`#09090B` text). Small `#4ADE80` dot for live status badge; `#F87171` for destructive admin actions.

## Data Model (SQLite)
- `admins`: `id`, `username` (UNIQUE), `password_hash`, `created_at`, `updated_at`
- `sessions`: `id`, `token_hash` (UNIQUE), `admin_id`, `expires_at`, `created_at`
- `profile`: singleton (`id = 1`), `display_name`, `handle`, `bio`, `avatar_url`, `status_text`, `status_active`, `verified`, `seo_title`, `footer_text`, `contact_email`, `contact_phone`, `contact_line`, `contact_location`, `updated_at`
- `links`: `id`, `title`, `subtitle`, `url`, `icon`, `category`, `is_featured`, `is_active`, `sort_order`, `clicks`, `created_at`
- `socials`: `id`, `platform`, `label`, `url`, `is_active`, `sort_order`, `clicks`
- `highlights`: `id`, `title`, `tag`, `summary`, `image_url`, `url`, `is_active`, `sort_order`, `clicks`, `created_at`
- `messages`: `id`, `sender_name`, `sender_contact`, `body`, `is_read`, `created_at`
- `analytics_events`: `id`, `event_type` (`page_view` | `link_click` | `social_click` | `highlight_click`), `target_id`, `day` (`YYYY-MM-DD`), `created_at`

## API Surface
- Public:
  - `GET /api/public/biolink` — profile + active links + socials + highlights
  - `POST /api/public/track` — record page view or click (returns updated URL only for valid items or 204/200)
  - `GET /go/link/:id`, `GET /go/social/:id`, `GET /go/highlight/:id` — server-side click tracking + safe redirect
  - `POST /api/public/messages` — submit contact form (rate limited + validated)
- Admin Auth:
  - `GET /api/admin/auth/status` — `{ setupRequired, authenticated, username }`
  - `POST /api/admin/auth/setup` — creates first admin (only when `admins` table is empty)
  - `POST /api/admin/auth/login` — verifies password, sets HttpOnly cookie (rate limited)
  - `POST /api/admin/auth/logout` — deletes session, clears cookie
  - `POST /api/admin/auth/password` — updates password (requires current password)
- Admin CRUD (all require valid session cookie):
  - `GET /api/admin/dashboard` — stats summary, 7-day series, top links, unread count
  - `GET /api/admin/data` — full editable dataset
  - `PUT /api/admin/profile`
  - `POST /api/admin/links`, `PUT /api/admin/links/:id`, `DELETE /api/admin/links/:id`, `POST /api/admin/links/reorder`
  - `POST /api/admin/socials`, `PUT /api/admin/socials/:id`, `DELETE /api/admin/socials/:id`, `POST /api/admin/socials/reorder`
  - `POST /api/admin/highlights`, `PUT /api/admin/highlights/:id`, `DELETE /api/admin/highlights/:id`, `POST /api/admin/highlights/reorder`
  - `GET /api/admin/messages`, `PATCH /api/admin/messages/:id`, `DELETE /api/admin/messages/:id`
  - `POST /api/admin/upload` — binary image upload (PNG/JPEG/WebP/GIF, max 2 MB, magic-byte check)
  - `GET /api/admin/export` — downloadable JSON backup
