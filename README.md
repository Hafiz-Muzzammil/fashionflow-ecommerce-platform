# FashionFlow — Clothing E-commerce & Store Management Platform

A premium, production-oriented full-stack clothing e-commerce website with an
integrated store management system. Built for real clothing brands, fashion
boutiques and retail clothing stores in Pakistan (PKR by default).

> **Live demo:** https://fashionflow.pages.dev — customer storefront and
> admin panel running on a real PostgreSQL database.
>
> Built by **Hafiz Muzzammil** — Full-Stack Developer | AI Automation
> Specialist. A complete clothing e-commerce and store management
> platform: storefront, variant-level inventory, orders, staff roles,
> notifications and profit reports, all backed by a real database.
>
> **Stack:** React + Vite + Tailwind CSS, Node.js + Express, PostgreSQL,
> JWT auth with role-based access. Deployed free on Cloudflare Pages,
> Render and Neon. Payment is Cash on Delivery plus a sandbox mock —
> no real gateway keys are included.
>
> **Security note:** seed data creates demo staff accounts for first
> login. Change every demo password and the JWT secret before any real
> use. No real secrets, keys or .env files are in this repository.

## What is included

| Area | Scope |
|---|---|
| Customer storefront | Homepage, shop/catalogue with search + filters + sort, product detail (size/color buttons, gallery, size guide, reviews, related products), cart, checkout (COD / mock online), account, orders, wishlist |
| Admin dashboard | Revenue, orders, customers, products, pending/completed orders, low stock, today's/monthly sales, charts, recent orders, best sellers — all from the database, never hardcoded |
| Product management | Categories, variants (size × colour, separate stock per variant), SKU, cost price, featured / best-seller flags, publish / unpublish |
| Inventory | Real-time variant stock, stock-in / stock-out, adjustments, low/out-of-stock alerts, movement history |
| Orders | Pending → Confirmed → Processing → Shipped → Delivered, plus Cancelled / Returned, status history with timestamps, invoice printing |
| CRM | Customers, totals, purchase history, search, account status |
| Marketing | Coupons (%, fixed, min order, expiry, usage limit), banners, newsletter subscribers |
| Staff & roles | Super Admin, Store Manager, Inventory Manager, Order Manager, Customer Support — role-based access |
| Finance & reports | Sales, gross revenue, cost, estimated gross profit, discounts, delivery charges, refunds, payment breakdown, CSV/Excel export |
| Settings | Store name/logo, contact, currency (PKR), delivery charges, free-delivery threshold, tax, payment methods, policies |

## Tech stack

- **Frontend:** React 18 + Vite, Tailwind CSS, React Router, Axios, lucide-react, Recharts
- **Backend:** Node.js + Express, REST APIs, JWT, bcryptjs, express-validator, helmet, express-rate-limit, CORS
- **Database (live):** Neon free Postgres via `DATABASE_URL` — parameterized queries only. (The original local build used SQL Server Express; that version lives elsewhere.)
- **Images:** Cloudinary free account (`CLOUDINARY_*` env vars on Render) so uploads survive restarts; local `/images` fallback only for local runs
- **Payments:** Cash on Delivery + mock sandbox gateway (no real money moves)

## Folder structure

```
fashionflow/                  # deploy copy — pushed to GitHub as-is
├── README.md
├── render.yaml               # Render Blueprint (free backend service)
├── docs/
│   ├── DEPLOY-FREE.md        # ⭐ free live deploy, exact step-by-step
│   ├── DELIVERY-CHECKLIST.md # first-login password + handover steps
│   ├── DESIGN-SYSTEM.md      # design research + tokens + components
│   ├── ARCHITECTURE.md       # folder structure, API, auth/roles, security
│   └── PHASE*-REPORT.md      # local build history
├── database/
│   ├── schema-postgres.sql   # Neon Postgres schema (run first)
│   └── seed-postgres.sql     # demo data (PKR) — run second
├── backend/
│   ├── package.json
│   ├── server.js
│   ├── .env.example
│   ├── config/db.js
│   ├── middleware/auth.js    # JWT verify
│   ├── middleware/roles.js   # role-based authorization
│   ├── middleware/errorHandler.js
│   ├── utils/                # pricing, validation helpers
│   └── routes/               # auth, products, orders, cart, coupons, admin
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js    # design tokens (teal accent, warm neutrals)
    ├── index.html
    └── src/
        ├── main.jsx, App.jsx, index.css
        ├── data/products.js  # seed-like local catalogue (until API wiring)
        ├── context/StoreContext.jsx  # cart + wishlist + auth state
        ├── components/       # Header, Footer, ProductCard, etc.
        └── pages/            # Home, Shop, ProductDetail, Cart, Checkout, …
```

## Go live — free (start here)

Follow **`docs/DEPLOY-FREE.md`** in order. Summary of the order (each
step produces a value the next one needs):

1. **Neon** — create the free Postgres project, copy the connection
   string (`?sslmode=require`), run `database/schema-postgres.sql` then
   `database/seed-postgres.sql` in the Neon SQL Editor.
2. **GitHub** — push this folder to a new **private** repo (real `.env`
   files are git-ignored; never commit one).
3. **Render** — create the free web service from the repo (Blueprint
   `render.yaml`, or manual: root directory `backend`, build
   `npm install`, start `npm start`), set the environment variables,
   test `https://<your-service>.onrender.com/api/health`.
   Render sets `PORT` automatically — do not set it yourself.
4. **Cloudinary** — free account; put cloud name / API key / API secret
   into Render's Environment so product images survive restarts.
5. **Cloudflare Pages** — connect the repo: root directory `frontend`,
   build command `npm run build`, output directory `dist`, environment
   variable `VITE_API_URL=https://<your-service>.onrender.com/api`.
6. **Back to Render** — set `CORS_ORIGIN` to the exact Pages URL
   (no trailing slash), save, wait for redeploy.
7. **First login + passwords + email** — log in once as demo Super Admin,
   then change every password and set up notifications per
   `docs/DELIVERY-CHECKLIST.md`.

### Demo accounts (seed data — MUST be changed immediately after first login)

> ⚠️ The seed creates these accounts only so you can log in the first
> time. The demo passwords are **not printed in this deploy copy** — use
> the demo password from your local setup notes / local README, then
> change every one of them immediately (Super Admin via "Change my
> password" in Admin, each staff member via Admin → Staff & roles →
> Reset password). Full steps: `docs/DELIVERY-CHECKLIST.md`.
> The login page does not show these accounts.

| Role | Email | Password |
|---|---|---|
| Super Admin | admin@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Store Manager | manager@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Inventory Manager | inventory@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Order Manager | orders@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Customer Support | support@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Customer (demo) | customer@fashionflow.pk | demo password (see local setup notes / change immediately) |

### Local run against Neon (optional, for testing before deploy)

```bash
cd backend && npm install
cp .env.example .env   # set DATABASE_URL (Neon), JWT_SECRET, CORS_ORIGIN=http://localhost:5173
npm run dev            # http://localhost:5000 — health: GET /api/health

cd ../frontend && npm install
cp .env.example .env   # set VITE_API_URL=http://localhost:5000/api
npm run dev            # http://localhost:5173
```

The local SQL Server version (SSMS, `schema.sql`, starter `.bat`) lives
in the separate local folder — it is intentionally not part of this
deploy copy, and its data does not sync to the live Neon database.

## Environment variables

Live values are typed into **Render → Environment** (backend) and
**Cloudflare Pages → Settings → Environment variables** (frontend) —
never committed to git. Templates with explanations:
`backend/.env.example`, `frontend/.env.example`. Exact step-by-step and
where each value comes from: `docs/DEPLOY-FREE.md`.

Backend (Render):

```
NODE_ENV=production
DATABASE_URL=postgresql://USER:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require
JWT_SECRET=<long random string you generate — never reuse an example>
CORS_ORIGIN=https://your-site.pages.dev
EMAIL_USER=            # Gmail that sends order emails (blank = email off)
EMAIL_APP_PASSWORD=    # Gmail App Password, not the normal password
NOTIFY_EMAIL=          # owner inbox for order notifications
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
# PORT is set by Render automatically — do not set it.
```

Frontend (Cloudflare Pages, Production):

```
VITE_API_URL=https://<your-render-service>.onrender.com/api
```

## Security rules (enforced, not optional)

- **Never trust the frontend for money.** Prices, discounts, delivery charges
  and order totals are always recalculated on the server from the database.
  See `backend/utils/pricing.js`.
- Parameterized queries only — no string-built SQL with user values.
- Passwords hashed with bcryptjs; JWT in `Authorization: Bearer <token>`.
- Role checks on every admin route (`middleware/roles.js`).
- Helmet, CORS allow-list, rate limiting on auth routes, input validation
  with express-validator on every write endpoint.
- No secrets in code or git. `.env` is git-ignored.

## Design

See `docs/DESIGN-SYSTEM.md`. Research mix (no single site copied):
Zara (hero), COS / Everlane (category tiles, product cards), ASOS (product
page, mobile-first), Reformation (storytelling, lookbook), H&M / Chanel
(polish, typography). Colours: white `#FFFFFF`, warm neutral `#FAF9F7`,
text `#111111`, muted `#6B7280`, **one accent: deep teal `#0F766E`**.
Inter / system fonts, square-ish cards, thin lines, no gradients.

## Phases

- **Phase 1 (done):** Architecture, design system, database schema + seed, backend + frontend scaffolds, working storefront UI on local data.
- **Phase 2 (started):** Backend APIs, auth + roles — route skeletons exist; handlers, validation and DB queries to be completed.
- **Phase 3 (done):** Customer frontend wired to real APIs (Axios +
  `VITE_API_URL`, JWT, demo-mode fallback with an honest banner);
  registration page; reviews submit; address management.
- **Phase 4 (done):** Admin dashboard + management modules wired to APIs
  (dashboard aggregates, product CRUD with local image upload, order detail
  + status flow, CRM, coupons, categories, staff list, settings).
- **Phase 5:** Inventory, orders, payments, reports.
- **Phase 6 (done):** Testing, security checks, bug fixing, optimization — Admin lazy-loaded (main chunk 802 kB → 342 kB, no chunk warning), seed customer totals fixed, rate limit raised 100 → 300/15 min, security review passed (see `docs/PHASE6-REPORT.md`), 11-workflow manual test script in `docs/TESTING.md`. Live deploy: `docs/DEPLOY-FREE.md`.

See `docs/PHASE1-REPORT.md` for the exact built / not-built list.
