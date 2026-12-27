# คู่มือ Deploy Biolink ลง Cloudflare Pages

โปรเจกต์นี้ปรับให้รันบน **Cloudflare Pages** (static assets + serverless functions) แล้ว โดยใช้:

- **Cloudflare Pages Assets** — เสิร์ฟหน้าเว็บ static (`public/`, `/admin/*`) อย่างเร็ว ฟรี
- **Cloudflare Pages Functions** — รัน API (`/api/*`) แบบ serverless
- **Cloudflare D1** — ฐานข้อมูล SQLite serverless เก็บข้อมูลโปรไฟล์ ลิงก์ เซสชัน ฯลฯ
- **Cloudflare R2** — เก็บไฟล์รูปภาพที่อัปโหลดจากหน้าแอดมิน

## โครงสร้างไฟล์ใหม่

```
wrangler.toml                    # ตั้งค่า Pages + D1 + R2
pages/functions/_middleware.js   # Middleware: security headers, CORS, เสิร์ฟ admin assets
pages/functions/_shared/         # โมดูลร่วม (config, db, auth, validation, utils, route, logger)
pages/functions/api/             # API route handlers (/api/public/..., /api/admin/...)
migrations/0001_initial.sql      # Schema สำหรับ D1
CLOUDFLARE_PAGES.md              # คู่มือนี้ (คุณกำลังอ่านอยู่)
```

ไฟล์เดิมใน `server/` (`server/index.js`, `server/api.js`, ฯลฯ) ยังคงใช้งานได้สำหรับรันบน **Node.js localhost** เหมือนเดิม (ไม่ได้ลบ)

## ขั้นตอนการ Deploy

### 1. ติดตั้ง Wrangler CLI

```bash
npm install -g wrangler
# หรือในโปรเจกต์
npm install --save-dev wrangler
```

แล้วล็อกอินเข้าบัญชี Cloudflare:

```bash
wrangler login
```

### 2. สร้างฐานข้อมูล D1

```bash
wrangler d1 create minimal-biolink
```

คำสั่งนี้จะแสดง `database_id` ให้นำไปใส่ใน `wrangler.toml`:

```toml
[[d1_databases]]
  binding = "DB"
  database_name = "minimal-biolink"
  database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"  # ใส่ id ที่ได้จากคำสั่งข้างบน
```

### 3. สร้าง R2 bucket สำหรับอัปโหลดรูปภาพ

```bash
wrangler r2 bucket create minimal-biolink-uploads
```

แล้วใส่ชื่อ bucket ใน `wrangler.toml` (ถ้ายังไม่ได้ใส่):

```toml
[[r2_buckets]]
  binding = "UPLOADS"
  bucket_name = "minimal-biolink-uploads"
```

### 4. ตั้งค่า Environment Variables

ใน **Cloudflare Dashboard > Workers & Pages > 项目ของคุณ > Settings > Environment variables** (Production) เพิ่ม:

| ตัวแปร | ค่าตัวอย่าง | คำอธิบาย |
|--------|------------|----------|
| `NODE_ENV` | `production` | บังคับให้เป็น production เพื่อเปิด HTTPS redirect + HSTS + cookie Secure |
| `ADMIN_USERNAME` | `admin` | ชื่อผู้ใช้แอดมิน (ตั้งล่วงหน้าได้) |
| `ADMIN_PASSWORD` | `รหัสผ่านอย่างน้อย 8 ตัว` | รหัสผ่านแอดมิน (ถ้าไม่ตั้ง จะต้องไปตั้งที่หน้า `/admin` ครั้งแรกเอง) |
| `FORCE_HTTPS` | `true` | บังคับ redirect ไป HTTPS |
| `TRUST_PROXY` | `true` | เชื่อถือ x-forwarded-proto จาก Cloudflare proxy |
| `ALLOWED_ORIGINS` | `https://your-domain.pages.dev` | อนุญาต CORS จากโดเมนนี้เท่านั้น (เว้นว่างได้ จะยอมรับ same-origin) |

หรือตั้งผ่านไฟล์ `.dev.vars` สำหรับทดสอบในเครื่อง:

```bash
# .dev.vars
NODE_ENV=production
ADMIN_USERNAME=admin
ADMIN_PASSWORD=Changeme1234
FORCE_HTTPS=false
TRUST_PROXY=true
ALLOWED_ORIGINS=http://localhost:5173
```

### 5. ทดสอบในเครื่อง (ก่อน deploy)

```bash
wrangler pages dev . --project-name minimal-biolink
```

จะเปิดเซิร์ฟเวอร์จำลองที่ `http://localhost:5173` เข้าทดสอบหน้าแรกและ `/admin` ได้ทันที

### 6. Deploy ขึ้น Cloudflare Pages

```bash
wrangler pages deploy . --project-name minimal-biolink
```

สำหรับ production (ผ่าน git integration) ให้เชื่อม GitHub repo กับ Cloudflare Pages แล้วตั้ง:

- **Production branch**: `main` (หรือ branch ที่คุณใช้)
- **Build command**: `(เว้นว่าง)` — Pages จะ deploy static assets + functions โดยอัตโนมัติ
- **Build output directory**: `(เว้นว่าง)` หรือ `.`
- **Functions directory**: `pages/functions`

หลัง deploy เสร็จ เว็บจะเปิดที่ `https://<project-name>.pages.dev` หรือโดเมนที่คุณตั้งไว้

### 7. ตั้งค่าบัญชีแอดมินครั้งแรก

หลังเปิดเว็บครั้งแรก:

- ถ้าตั้ง `ADMIN_USERNAME` และ `ADMIN_PASSWORD` ไว้แล้ว → ระบบจะสร้างบัญชีอัตโนมัติ เข้า `/admin` แล้วล็อกอินได้เลย
- ถ้ายังไม่ตั้ง → เข้า `/admin` จะแสดงหน้าตั้งค่าบัญชีแอดมินครั้งแรก (setup) ให้คุณตั้งชื่อผู้ใช้และรหัสผ่าน

## ความแตกต่างจากเวอร์ชัน Node.js เดิม

| รายการ | Node.js (localhost) | Cloudflare Pages |
|--------|---------------------|------------------|
| ฐานข้อมูล | `node:sqlite` (ไฟล์ `.db` ในเครื่อง) | Cloudflare D1 |
| รหัสผ่านแฮช | scrypt | PBKDF2 (Web Crypto API) |
| รูปภาพอัปโหลด | เก็บเป็นไฟล์ใน `data/uploads/` | เก็บใน R2 bucket (`/uploads/<uuid>.png`) |
| เซสชัน | เก็บใน SQLite ไฟล์เดียว | เก็บใน D1 table `sessions` |
| Rate limiter | In-memory Map (ต่อ instance) | In-memory Map (ต่อ isolate — เหมาะสำหรับใช้งานทั่วไป; สำหรับ traffic สูงควรใช้ D1/KV ร่วม) |

## การแก้ไขโค้ด frontend

ไฟล์ใน `public/` และ `server/views/admin/` เรียก API ด้วย path relative (`/api/public/...`, `/api/admin/...`) ดังนั้นหลัง deploy ขึ้น Pages แล้ว frontend จะเรียก API บนโดเมนเดียวกันได้ทันที ไม่ต้องแก้ URL

## หมายเหตุ

- `data/` โฟลเดอร์ (ไฟล์ `.db` เดิม) จะไม่ถูกอัปโหลดขึ้น Pages (อยู่ใน `.gitignore` แล้ว) ฐานข้อมูลจริงจะอยู่บน D1 แทน
- ไฟล์รูปภาพเก่าใน `data/uploads/` จะไม่ถูกย้ายอัตโนมัติ ต้องอัปโหลดใหม่ผ่านหน้าแอดมินบน Cloudflare
- หากต้องการใช้โดเมนของตัวเอง ให้ตั้งใน Cloudflare Pages > Custom domains
