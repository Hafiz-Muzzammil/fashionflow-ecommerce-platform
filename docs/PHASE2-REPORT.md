# FashionFlow — Phase 2 Report (Backend APIs)

**Date:** 11 December 2026 · **Status:** Phase 2 complete (code) — live-DB testing still pending
**Cost so far:** Rs 0 — no paid service, account or package was used.

Phase 1 design tokens, schema and frontend are untouched. No frontend file
was changed in this phase.

## What was implemented

### Shared helpers — `backend/utils/helpers.js` (new)
- `resolveCustomerId()` — JWT `customerId` or lookup by `UserId`; staff
  accounts correctly resolve to "no customer row".
- `getStoreSettings()` — `StoreSettings` as a `{ key: value }` map.
- `getCouponByCode()` — case-insensitive lookup.
- `assertCouponUsable()` — active, date window, usage limit, minimum order.
- `getOrderDetail()` — order + snapshot items + status history + payments.
- `restoreStock()` — cancel/return stock restore inside a transaction, with
  `InventoryTransactions` ledger entries and cached `Products.StockQty`
  refresh. Works with a pool or a transaction (both expose `.request()`).

### Database migration — `database/migrations/002-add-idempotency-key.sql` (new)
- Adds `Orders.IdempotencyKey NVARCHAR(100) NULL` + filtered unique index
  on `(CustomerId, IdempotencyKey) WHERE IdempotencyKey IS NOT NULL`.
- **Must be run before testing checkout** (after `schema.sql`/`seed.sql`):
  `sqlcmd -S localhost -d FashionFlowDB -i database/migrations/002-add-idempotency-key.sql`
  (or paste into SSMS). Phase 1's schema had no idempotency column; this
  migration adds it rather than silently storing the key elsewhere.

### Cart — `backend/routes/cart.js` (was 501, now real)
- `GET /api/cart` — customer's cart with joined variant/product/image lines,
  `lineTotal`, `subtotal`, `itemCount`. Empty-cart object when none exists.
- `POST /api/cart/items` — add, merging with an existing variant line;
  rejects unavailable / out-of-stock variants and quantities above stock
  (409 with the available count).
- `PUT /api/cart/items/:id` — set quantity (1–10, stock-checked). Note: the
  Phase 1 skeleton wrongly applied `cartItemValidation` (which requires
  `variantId`) to this route; it now validates only `quantity`.
- `DELETE /api/cart/items/:id` — remove one line (ownership-checked).
- `DELETE /api/cart` — clear the whole cart.
- Cart persists per logged-in customer (`Carts`/`CartItems`). Guest-cart
  merge is intentionally NOT implemented (Phase 1 decision).

### Orders / checkout — `backend/routes/orders.js` (was 501, now real)
- `POST /api/orders` — checkout in **one transaction**:
  1. Items come from the body, or fall back to the customer's cart; duplicate
     variant lines are merged. Any price/total sent by the client is ignored.
  2. `X-Idempotency-Key` header: replaying the same key + customer returns
     the original order (`duplicate: true`) without deducting stock again.
  3. Variant rows are re-read with `UPDLOCK, ROWLOCK`; price and stock come
     from the DB. Coupon is validated against the real subtotal; totals come
     from `utils/pricing.js` (server-side only).
  4. Inserts `Orders` (with price snapshot fields) + `OrderItems` (unit
     price/cost/size/colour/SKU at purchase time) + `Payments` + first
     `OrderStatusHistory` row (`Pending`).
  5. Stock is decremented atomically (`UPDATE ... WHERE StockQty >= @qty`,
     second guard inside the transaction), `Inventory` is mirrored, a `Sale`
     ledger row is written per line, and cached product stock is refreshed.
  6. Coupon `UsageCount + 1`; customer `TotalOrders + 1` / `TotalSpent`;
     ordered lines are removed from the cart. COD payment stays `Pending`;
     mock online payment is marked `Paid` with ref `MOCK-<orderNumber>`
     (sandbox only — no real money, see `PAYMENT_MODE=mock`).
  7. Any failure rolls the whole transaction back — no partial orders, no
     partial stock deduction.
- `GET /api/orders/mine` — own orders, paginated, with item counts.
- `GET /api/orders/:id` — owner or any staff member (403 otherwise).
- `GET /api/orders` — staff list; `?status=&search=&paymentStatus=&page=&limit=`.
  `search` matches `OrderNumber` (LIKE) or numeric `OrderId`.
- `PUT` and `PATCH /api/orders/:id/status` — staff (Order Manager / Store
  Manager; Super Admin bypass). State machine enforced:
  `Pending → Confirmed → Processing → Shipped → Delivered`,
  `Cancelled` from Pending/Confirmed/Processing, `Returned` from Delivered.
  Every change writes `OrderStatusHistory`. `Cancelled`/`Returned` restores
  stock once via the ledger, adjusts customer totals, and refunds a Paid
  payment. `Delivered` marks a COD payment `Paid` (cash collected).
- `PUT` and `POST /api/orders/:id/cancel` — owner or staff, **only from
  Pending/Confirmed**; restores stock in a transaction.
- `POST /api/orders/:id/return` — staff, only from Delivered; restores stock.

### Coupons — `backend/routes/coupons.js` (was 501, now real)
- `POST /api/coupons/validate` — logged-in customer. Checks existence,
  active flag, date window, usage limit, minimum order. Subtotal comes from
  the request or is computed from the customer's cart (DB prices). Returns
  the server-side `discountAmount`.
- `GET /api/coupons` — admin list, paginated.
- `POST /api/coupons` — admin create (code upper-cased, unique check 409,
  percentage capped at 100).
- `PUT /api/coupons/:id` — admin edit, including `isActive` (deactivate).
- `DELETE /api/coupons/:id` — admin **deactivate** (soft: the row is never
  hard-deleted because orders reference it).

### Wishlist — `backend/routes/wishlist.js` (was 501, now real)
- `GET /api/wishlist` — with product name/price/image.
- `POST /api/wishlist` — **toggle** by `productId`; returns
  `{ wishlisted: true|false }` and the updated list.
- `DELETE /api/wishlist/:productId` — remove explicitly.

### Customers (CRM) — `backend/routes/customers.js` (was 501, now real)
- `GET /api/customers` — staff list with `?q=` (name/email/phone),
  `?isActive=`, pagination. `totalOrders` / `totalSpent` are live SQL
  aggregates: orders = non-cancelled; spent = Delivered orders only.
- `GET /api/customers/:id` — profile + addresses + last 20 orders + totals.
- `PUT /api/customers/:id/status` — block/unblock (`{ isActive }`); blocking
  also deactivates the linked `Users` login, in one transaction.

### Admin — `backend/routes/admin.js` (was 501, now real)
- `GET /api/admin/dashboard` — all from DB aggregates, nothing hardcoded:
  `totalRevenue` (Delivered only), `totalOrders`, `totalCustomers`,
  `totalProducts` (published), `pendingOrders`, `completedOrders`,
  `lowStock` (variants < 5, top 10 with product info) + `lowStockCount`,
  `todaySales`, `monthlySales`, `revenueByDay` (last 30 days),
  `recentOrders` (10), `bestSellers` (top 5 by units sold, non-cancelled).
- `GET /api/admin/reports/sales?from&to&group=daily|weekly|monthly` —
  per-period rows (orders, gross revenue, discounts, delivery, refunds)
  plus a summary with payment-method breakdown, top products, and
  estimated gross profit. Profit is computed only from lines with a known
  cost price; `profitIncomplete: true` is returned when any delivered line
  lacks a cost (profit is then partial, never silently zero).
- `GET /api/admin/reports/export.csv?from&to` — per-order CSV download
  (proper CSV escaping, `Content-Disposition: attachment`).
- `GET /api/admin/settings` and `PUT /api/admin/settings` — read/upsert of
  allowlisted store settings only (unknown keys rejected, numeric settings
  validated). Implemented now because the dashboard/reports read them; the
  settings UI lands in Phase 4.

### Categories — `backend/routes/categories.js`
- `POST /api/categories` — admin create. Slug auto-generated when omitted,
  unique check (409), parent category validated when given.

### Products — `backend/routes/products.js`
- `POST /api/products` — admin create in one transaction: product + images +
  variants (SKU unique, size/colour combos unique), `Inventory` mirrors and
  opening `StockIn` ledger entries, cached stock sum refreshed.
- `PUT /api/products/:id` — admin edit. Partial product fields; variants are
  upserted by `variantId` (update) or inserted (new); omitted variants are
  **left untouched, never deleted** (past orders reference them). Images
  replace the set only when `images[]` is sent. Stock changes write an
  `Adjustment` ledger entry with the delta. SKU/slug uniqueness re-checked.
- `DELETE /api/products/:id` — unchanged: unpublish (soft-delete).
- **Bug fix:** the `GET /api/products` list query previously did not re-bind
  filter parameters (`q`, `category`, price, size, colour) on its second
  query, so filtered lists would fail. Filters are now bound to both the
  count and list queries.

### Tests — `backend/test-pricing.js` (new) + `npm test`
- 11 checks, all passing: the Phase 1 verified total (7497 − 10% = 6747.30,
  free delivery), fixed coupon, below-threshold delivery, percentage cap,
  discount-never-exceeds-subtotal, minimum-order 400, tax, exact-threshold
  free delivery, profit with known costs (3797), profit `null` when any cost
  is unknown, order-number format/uniqueness.
- Two test expectations were corrected during the run (not the code):
  a 100%-discounted order charges no delivery by design, and 1000 draws
  from 9000 suffixes must collide sometimes — checkout's DB uniqueness
  check + regenerate is the real guard there.

## Verified in this phase
- `npm install` OK; `node --check` passes on all 18 backend files.
- `npm test` — all 11 pricing checks passed.
- Live server: `GET /api/health` → **200**. Unauthenticated
  `GET /api/cart`, `GET /api/admin/dashboard`, `POST /api/coupons/validate`,
  `GET /api/wishlist` → **401** (routes mounted, auth enforced).
  `GET /api/products` without SQL Server → safe **500 JSON** (no stack leak),
  unknown route → **404**. Same as Phase 1: no SQL Server instance exists
  in this environment.
- Frontend `npm run build` still passes (same pre-existing 633 kB chunk
  warning as Phase 1; no frontend file was touched).

## What is NOT yet built / still needs a live database to verify
- **No SQL Server instance was available here**, so `schema.sql` + `seed.sql`
  + migration 002 are written but **not yet executed against a live server**,
  and the new handlers have not been exercised end-to-end against real data.
  That is the first step on the client's machine (SSMS, free Express).
  Until then, every DB-backed endpoint returns the safe 500 above.
- Phase 3: frontend wired to the real API (Axios + `VITE_API_URL`),
  registration page, reviews submit, address management.
- Phase 4: admin product/category/coupon CRUD UI with image upload
  (Cloudinary optional), staff management, customer detail UI, settings UI,
  dashboard wired to `GET /api/admin/dashboard`.
- Phase 5: inventory adjustments + movement history UI, invoice printing,
  finance reports UI + CSV export button, mock payment verification.
- Phase 6: end-to-end testing of the 11 workflows in the brief, security
  review, performance pass.
- Known seed inconsistency (pre-existing, not introduced here): the cached
  `Customers.TotalOrders/TotalSpent` values in `seed.sql` do not match the
  seeded orders (e.g. demo customer shows 7497 but seeded delivered orders
  total 5998). CRM and checkout now maintain these from live orders; the
  aggregates in `GET /api/customers` are computed, not read from the cache.

## How to test (after SQL Server + schema + seed + migration 002)

```bash
cd backend
npm install
cp .env.example .env   # set DB_* and a long JWT_SECRET
npm run dev            # http://localhost:5000
npm test               # pricing checks (no DB needed)
```

```bash
# 1. Health + login (demo customer from seed.sql)
curl http://localhost:5000/api/health
TOKEN=$(curl -s -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"customer@fashionflow.pk","password":"<demo password - see local setup notes>"}' | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).token))")

# 2. Cart: add variant 1 (Classic White Shirt, M, Black) x2, then view
curl -s -X POST http://localhost:5000/api/cart/items -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"variantId":1,"quantity":2}'
curl -s http://localhost:5000/api/cart -H "Authorization: Bearer $TOKEN"

# 3. Coupon validate (uses the cart subtotal)
curl -s -X POST http://localhost:5000/api/coupons/validate -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"code":"WELCOME10"}'

# 4. Checkout (server-side totals; replay the same key to test idempotency)
curl -s -X POST http://localhost:5000/api/orders -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -H "X-Idempotency-Key: test-order-001" \
  -d '{"paymentMethod":"COD","shippingName":"Demo Customer","shippingPhone":"03051234567","shippingAddress":"House 12, Street 5, Gulberg III","shippingCity":"Lahore","couponCode":"WELCOME10"}'
# run the same command again -> same order returned, "duplicate": true, no second stock deduction

# 5. My orders + order detail
curl -s "http://localhost:5000/api/orders/mine" -H "Authorization: Bearer $TOKEN"
curl -s http://localhost:5000/api/orders/5 -H "Authorization: Bearer $TOKEN"

# 6. Wishlist toggle
curl -s -X POST http://localhost:5000/api/wishlist -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"productId":7}'

# 7. Admin: login as admin@fashionflow.pk / demo password (see local setup notes / change immediately), then
curl -s http://localhost:5000/api/admin/dashboard -H "Authorization: Bearer $ADMIN_TOKEN"
curl -s "http://localhost:5000/api/admin/reports/sales?group=daily" -H "Authorization: Bearer $ADMIN_TOKEN"
curl -s http://localhost:5000/api/admin/reports/export.csv -H "Authorization: Bearer $ADMIN_TOKEN" -o orders.csv
curl -s http://localhost:5000/api/customers -H "Authorization: Bearer $ADMIN_TOKEN"

# 8. Staff order flow (login as orders@fashionflow.pk / demo password (see local setup notes / change immediately))
curl -s -X PUT http://localhost:5000/api/orders/5/status -H "Authorization: Bearer $STAFF_TOKEN" \
  -H "Content-Type: application/json" -d '{"status":"Confirmed"}'
# invalid jump, e.g. Pending -> Shipped, must return 400

# 9. Customer cancel (Pending/Confirmed only; restores stock)
curl -s -X PUT http://localhost:5000/api/orders/5/cancel -H "Authorization: Bearer $TOKEN"

# 10. Admin creates a category + product with variants
curl -s -X POST http://localhost:5000/api/categories -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" -d '{"name":"New Season"}'
curl -s -X POST http://localhost:5000/api/products -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Kurta","categoryId":5,"basePrice":2999,"variants":[{"size":"M","colour":"Black","sku":"TEST-001-BLK-M","price":2999,"stockQty":10}]}'
```

## Decisions / notes
- All SQL is parameterized (`request.input(...)`); the only dynamic SQL
  fragments are fixed server-side constants (sort order map, report grouping
  map, `IN`-free `WHERE` builders). No user input is concatenated into SQL.
- `Orders.IdempotencyKey` needed a migration because Phase 1's schema did
  not include it; storing the key anywhere else (e.g. `Payments`) would
  have hidden it from the order itself.
- COD payments become `Paid` on delivery; mock online payments are `Paid`
  at checkout with a `MOCK-` reference. A real gateway must verify
  server-side (webhook + signature) before marking paid — Phase 5.
- Dashboard `totalRevenue` counts Delivered orders only, while
  today/monthly sales count non-cancelled orders; the definitions are
  stated in `admin.js` and in this report so the numbers are never silently
  redefined later.
