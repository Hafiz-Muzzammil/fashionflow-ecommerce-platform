# FashionFlow — Phase 4 Report (Admin wired to real APIs)

**Date:** 11 December 2026 · **Status:** Phase 4 complete (code) — live-DB end-to-end testing still pending
**Cost so far:** Rs 0 — no paid service, account or package was used. Image
uploads are local disk (multer) only; Cloudinary remains an optional env
placeholder and is never required.

Phase 1 design tokens/colours are untouched. No Phase 2 route changed
behaviour except three additive changes in `admin.js` (upload endpoint,
staff list, admin product list) and three policy keys added to the settings
allowlist — all listed below.

## What was built

### Backend

**`backend/package.json`** — added `multer@^2.5.0` (installed). No other
new dependency.

**`backend/routes/admin.js`** (additive only — dashboard/reports/settings
handlers unchanged):
- `POST /api/admin/upload` — staff only. Multer disk storage to
  `backend/uploads/images/`, image MIME filter (JPEG/PNG/WebP/GIF/AVIF),
  5 MB limit, unique filenames. Returns `{ url: '/images/<file>' }`.
  Uploaded files are git-ignored (`backend/.gitignore` gains `uploads/`).
- `GET /api/admin/staff` — **Super Admin only**. Staff users (every role
  except Customer) with role, department, employee code, active flag.
  Parameterized query; no user input in SQL.
- `GET /api/admin/products` — staff only. **All** products (published and
  unpublished) with category, variant count and total stock, paginated.
  The public `GET /api/products` still returns published rows only, so the
  admin table needed its own endpoint instead of weakening the public one.
- Settings allowlist gains `return_policy`, `shipping_policy`,
  `privacy_policy` so the settings form can save the store policies the
  brief asks for. Unknown keys are still rejected.

**`backend/server.js`** — serves the upload folder statically at
`/images` (`express.static(backend/uploads/images)`). Nothing else changed.

### Frontend API layer

- `frontend/src/api/admin.js` — added `listProducts()` (GET
  `/admin/products`), `staff()` (GET `/admin/staff`), `uploadImage(file)`
  (multipart POST `/admin/upload`; the returned `/images/...` URL is made
  absolute against the backend origin so it also loads while the
  storefront runs on the Vite dev server).
- `frontend/src/api/client.js` — added the `API_ORIGIN` export (API URL
  without the trailing `/api`).
- `frontend/src/api/products.js` — added `create()`, `update()`,
  `remove()` (soft-delete = unpublish, per the backend) and
  `createCategory()`.

### StoreContext — admin product CRUD

- `adminCreateProduct / adminUpdateProduct / adminDeleteProduct` (new,
  exposed in the context value). One payload shape from the Admin form:
  API mode sends it straight to POST/PUT/DELETE `/api/products` and then
  refreshes the catalogue; demo mode converts it to the local seed shape
  so the same form works offline. All return `{ ok, message }` — the Admin
  page shows the server's message on failure, never a fake success.

### Admin page — `frontend/src/pages/Admin.jsx` (rewritten, same tokens)

**Role gating (task 7).** Tabs are filtered by the logged-in staff role
from `/auth/me` (via context `user.role`); a role that cannot see a tab
never gets it rendered, and the active tab falls back to the first allowed
one. The backend enforces the same rules — hiding a tab is UX, not the
security boundary.
- Super Admin: all 8 tabs. Store Manager: Dashboard, Orders, Products,
  Customers, Coupons, Categories, Settings. Inventory Manager: Dashboard,
  Products, Categories. Order Manager: Dashboard, Orders. Customer
  Support: Dashboard, Orders (read-only — no status buttons), Customers.
- Product Delete is Store Manager / Super Admin only (matches the
  backend, where DELETE allows Store Manager); Inventory Manager can
  create/edit and publish/unpublish.

**Dashboard (task 1).** In API mode it calls `GET /api/admin/dashboard`
on tab entry: all 8 cards (revenue, orders, customers, products, pending,
delivered, today, this month), the 30-day revenue chart from
`revenueByDay`, recent orders, best sellers (units sold) and the low /
out-of-stock lists all come from the response. If the dashboard call
fails, the error is shown and the page falls back to the Phase 1
demo-mode computation with an honest label. In demo mode (API down) the
computed stats are used, including the estimated gross-profit card
(profit needs cost data, which the dashboard endpoint does not return —
profit reporting is a Phase 5 reports item).

**Products (task 2).** API mode lists via `GET /api/admin/products`
(published + unpublished, variant counts, total stock). Add/Edit opens a
full form: name, category (from `GET /api/categories`), brand, base /
original / cost price, description, featured / best-seller / new-arrival /
published flags, image upload (file → `POST /admin/upload`, or paste a
URL; thumbnails with remove) and a variant table (size XS–XXL/Free,
colour + hex swatch, SKU with an Auto button, per-variant price / cost /
stock, add/remove rows). Client validation: name, category, non-negative
prices, at least one variant, unique SKUs, whole-number stock. Save goes
through the context CRUD above; Publish/Unpublish toggles via PUT (API)
or a device-local flag (demo); Delete asks for confirmation, then
unpublishes via the API (past orders keep working) or removes locally in
demo mode.

**Orders (task 3).** The Phase 3 staff order list is kept and extended:
server search by order number/ID (`GET /orders?search=`), status filter
chips, and a full detail panel per order — customer, shipping address and
phone, items with SKU/size/colour and line totals, subtotal / discount /
delivery / tax / total, coupon, payment method + status, and the complete
status history with timestamps and who changed it (fetched via
`GET /orders/:id` in API mode; the context order is used in demo mode).
Status buttons follow the server state machine (Pending → Confirmed →
Processing → Shipped → Delivered, plus Cancelled and Returned) through
`updateOrderStatus()`; a failed transition shows the server's message.

**Customers (task 4).** API mode lists via `GET /api/customers` with
server search (`?q=` name/email/phone). Clicking a customer loads
`GET /api/customers/:id`: profile, addresses, last 20 orders, live totals
and a Block/Unblock button (`PUT /api/customers/:id/status`). Demo mode
keeps the Phase 1 computed customer cards (from orders) with a local
detail view; blocking is honestly labelled API-only there.

**Coupons (task 5).** Full list/create/edit/deactivate via the coupons API
(code, type %/fixed, value, min order, max discount, usage limit, valid
from/to, active flag). Deactivate asks for confirmation (soft-deactivate,
orders keep their discount). Demo mode uses a device-local coupon list
with the same form, labelled as such.

**Categories (task 6).** List via `GET /api/categories` (with product
counts) and create via `POST /api/categories` (name, description,
optional parent). Demo mode adds to a device-local list.

**Staff (task 6).** `GET /api/admin/staff` table (name, email, role,
department, employee code, status, joined) for Super Admin only; demo
mode shows the seed staff accounts. There is deliberately **no**
create-staff button: no staff-creation endpoint exists, and inventing one
would be a fake button. The page says plainly that staff accounts are
created by registering a user and assigning the staff role in the
database.

**Settings (task 6).** `GET/PUT /api/admin/settings` form with allowlisted
keys only: store name/email/phone/address, currency (PKR default),
delivery charge, free-delivery threshold, tax rate, COD + online-payment
(sandbox) toggles, return window, Facebook/Instagram URLs, and the three
policy textareas (return, shipping, privacy). Demo mode saves to device
local state, labelled as such.

**Demo-mode fallback everywhere.** Every tab works with the API down:
dashboard (computed), products (local CRUD), orders (local status flow),
customers (computed), coupons (local list), categories (local list),
staff (seed accounts), settings (local save). Each fallback is labelled
"Demo mode" in the header so sample data is never mistaken for live data.

## Verified in this phase

- Frontend **`npm run build` passes** (same pre-existing chunk-size
  warning as Phases 1–3 — 774 kB JS, mostly Recharts; code-splitting is a
  Phase 6 item).
- `node --check` passes on all touched backend files (`routes/admin.js`,
  `server.js`, plus re-checked `routes/products.js`, `customers.js`,
  `coupons.js`, `orders.js`, `categories.js`, `utils/helpers.js`).
- Backend **`npm test` — all 11 pricing checks passed** (unchanged).
- Live backend smoke test (no SQL Server here, as in Phases 1–3):
  `GET /api/health` → **200**; `POST /api/admin/upload`,
  `GET /api/admin/staff`, `GET /api/admin/products`,
  `GET /api/admin/dashboard` without a token → **401**; upload with a bad
  token → **401**; `GET /images/nope.jpg` → **404** (static route
  mounted, file absent — expected).
- `vite preview` serves the production build: `/` → **200**, `/admin` →
  **200**.

## What is NOT yet built / still needs a live database to verify

- **No SQL Server instance was available here**, so the API path has not
  been exercised end-to-end against real data. The dashboard, product
  create/edit, order detail, customer block, coupon and settings flows
  need the live-DB test below before they can be called proven. Until
  then they return the safe 500/401s above when the DB is down.
- **Phase 5 remains:** inventory adjustments + movement-history UI,
  returns/refunds UI beyond the order status flow, invoice printing,
  finance reports UI + CSV export button (the backend endpoints already
  exist from Phase 2), mock payment verification, newsletter endpoint.
- The dashboard has no gross-profit card in API mode (the dashboard
  endpoint does not return cost-based profit; the Phase 2 sales report
  does — its UI is Phase 5).
- Staff creation has no UI (no endpoint exists by design in this phase).
- Chunk-size warning grew 725 kB → 774 kB (admin forms + same Recharts
  bundle); code-splitting is a Phase 6 optimisation.
- Known seed inconsistency from Phase 2 still stands (cached
  `Customers.TotalOrders/TotalSpent` in `seed.sql` vs live aggregates).

## How to test (after SQL Server + schema + seed + migration 002)

```bash
# 1. SQL Server Express (free): run database/schema.sql, database/seed.sql,
#    then database/migrations/002-add-idempotency-key.sql
# 2. Backend:
cd backend && npm install && cp .env.example .env   # set DB_* + JWT_SECRET
npm run dev                                          # http://localhost:5000
# 3. Frontend:
cd frontend && npm install && npm run dev            # http://localhost:5173
# The demo-mode banner must DISAPPEAR.
```

Then, logged in as **admin@fashionflow.pk / demo password (see local setup notes / change immediately)** (Super Admin):
1. **Dashboard** — cards, 30-day chart, recent orders, best sellers and
   low-stock list must match the database (compare with
   `curl -s http://localhost:5000/api/admin/dashboard -H "Authorization: Bearer $TOKEN"`).
   Stop the backend and reload: the page falls back to computed sample
   data with the "Demo mode" label.
2. **Products** — Add product: fill the form, add 2 variants (e.g. M/Black
   and L/Black with different SKUs and stock), upload an image file (it
   must appear under `backend/uploads/images/` and load at
   `http://localhost:5000/images/<file>`), save. The product must appear
   in the shop with the right variant stock. Edit it: change a variant's
   stock and price, save, and check the shop reflects it. Unpublish it:
   it leaves the shop but past orders still open. Delete (unpublish) asks
   for confirmation first.
3. **Orders** — place a customer order first (see PHASE3-REPORT), then in
   Admin > Orders: search by its order number, open View detail (items,
   totals, payment, full status history), move it Pending → Confirmed →
   Processing → Shipped → Delivered (each step writes history), and check
   the variant stock drops once at checkout and does not change on status
   moves. Cancel a Pending order and check its stock is restored. Mark a
   Delivered order Returned and check the same.
4. **Customers** — search for the demo customer, open the detail (orders,
   totals, addresses), Block the account, then confirm that login as
   `customer@fashionflow.pk` fails; Unblock it again.
5. **Coupons** — create `TEST15` (15%, min Rs 1000, expires next month),
   apply it at customer checkout (server-validated), then edit it and
   deactivate it; a deactivated coupon must stop validating.
6. **Categories** — create "Winter Collection", then use it in the Add
   product form's category dropdown.
7. **Staff** — the tab lists the 5 seeded staff accounts with roles.
   Log in as **orders@fashionflow.pk / demo password (see local setup notes / change immediately)** (Order Manager):
   only Dashboard + Orders tabs are visible, and status buttons work.
   Log in as **support@fashionflow.pk / demo password (see local setup notes / change immediately)** (Customer
   Support): Dashboard, Orders (read-only, no status buttons) and
   Customers are visible; the Products tab is not.
   Log in as **inventory@fashionflow.pk / demo password (see local setup notes / change immediately)**: Dashboard,
   Products and Categories only; no Delete button on products.
8. **Settings** — change the delivery charge and free-delivery threshold,
   save, reload the page: the header badge and the values must persist
   (check `GET /api/admin/settings` too). Try saving with an unknown key
   via curl — it must be rejected with 400.
9. **Upload security** — uploading a non-image file (e.g. `.exe`) to
   `POST /api/admin/upload` with a staff token must be rejected with 400.
```

## Decisions / notes

- The admin product list got its own endpoint (`GET /api/admin/products`)
  instead of adding an `includeUnpublished` flag to the public catalogue
  route, so the public shop can never leak unpublished products.
- Uploaded image URLs are stored absolute (`http://localhost:5000/images/…`)
  in the product record. That keeps them working from the Vite dev server;
  in production the same value is the public backend origin. Cloudinary
  is still supported only as an env placeholder — no code path requires it.
- Role gating in the frontend mirrors the backend role lists exactly
  (same role names, same tab/module mapping). The backend remains the
  authority: every admin route re-checks the role server-side.
- All SQL in the new endpoints is parameterized; the only new dynamic
  values are the multer filename (server-generated) and the static
  upload path.
