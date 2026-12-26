# FashionFlow — Phase 5 Report (Inventory, orders, payments, reports)

**Date:** 11 December 2026 · **Status:** Phase 5 complete (code) — live-DB end-to-end testing still pending
**Cost so far:** Rs 0 — no paid service, account or package was used. No real
payment gateway was added; the mock sandbox is the only "online" payment.

Design tokens/colours are untouched (same teal `#0F766E`, warm neutrals,
Inter, 2px radius, no gradients). No Phase 2 route changed behaviour except
one additive fix in `orders.js` (below).

## What was built

### 1. Inventory — backend (`backend/routes/admin.js`)

Three new staff-guarded endpoints (Super Admin bypasses; Store Manager and
Inventory Manager allowed; Order Manager / Customer Support get 403):

- `GET /api/admin/inventory` — every active variant: SKU, product, size,
  colour, hex, price, `StockQty`, low-stock threshold (from `Inventory`,
  default 5).
- `GET /api/admin/inventory/low-stock?threshold=5` — variants below the
  threshold, lowest first.
- `GET /api/admin/inventory/transactions?variantId=&type=&page=&limit=` —
  movement ledger joined to variant/product/user, newest first. `type` is
  validated against the fixed list (`StockIn`, `StockOut`, `Adjustment`,
  `Sale`, `Return`, `Damage`).
- `POST /api/admin/inventory/adjust` — `{ variantId, quantityChange,
  reason?, transactionType? }`. One transaction: variant row locked
  (`UPDLOCK, ROWLOCK`), new stock computed from the DB, removal below zero
  rejected with 400 (nothing changes), `ProductVariants` + `Inventory`
  mirror updated, an `InventoryTransactions` row written, cached
  `Products.StockQty` refreshed. `transactionType` defaults to `StockIn`
  for a positive change and `StockOut` for a negative one; `Adjustment`
  is accepted explicitly.

### 2. Inventory — frontend (`frontend/src/pages/Admin.jsx`, new Inventory tab)

Visible to Super Admin, Store Manager and Inventory Manager. Shows three
summary cards (total variants, low stock, out of stock), a stock-adjustment
form (variant dropdown with live stock, signed quantity change, type
Auto/StockIn/StockOut/Adjustment, reason; client validation: variant
required, non-zero whole number, sign must match the chosen type), the
variant-level stock table (SKU, product, size, colour, stock, Low/Out/In
status badges), and the movement-history table (date, product/variant,
type incl. `Order #id` for sale/return entries, signed qty change,
stock-after, reason/by). In API mode the tables come from the endpoints
above; in demo mode the table is derived from the local catalogue, the
adjustment updates local stock via a new context helper
(`adjustLocalVariantStock`) and the movement is recorded in a session-local
list, both labelled as demo.

### 3. Returns & refunds

- Backend: `POST /api/orders/:id/return` already existed (Delivered only,
  restores stock once, marks a Paid payment `Refunded`). **Fix in
  `backend/routes/orders.js` (`applyStatusChange`):** the `Orders`
  row's `PaymentStatus` now follows the `Payments` row — it becomes
  `Refunded` when a Paid payment is refunded on cancel/return, and `Paid`
  when a COD payment is collected on delivery. Previously only the
  `Payments` row changed, so order detail/invoices could show a stale
  payment status. The refund amount is the full order total.
- Frontend: Admin order detail has a **Return & refund** button for
  Delivered orders (confirmation dialog shows the refund amount; uses
  `POST /orders/:id/return` via a new `returnOrder()` context method,
  not the generic status button). Order detail (admin + customer account)
  now shows the refund amount and status when a payment is Refunded.
  Demo mode mirrors the return locally (status → Returned, stock
  restored, payment → Refunded).

### 4. Invoice printing

- New shared component `frontend/src/components/Invoice.jsx` — store name/
  address/email/phone, TAX INVOICE header, order number + date, bill-to
  (customer, address, phone), payment method + status + coupon, items table
  (name, size/colour, SKU, qty, price, line total), subtotal / discount /
  delivery / tax / total, refund line when refunded, thank-you + 7-day
  exchange note.
- Print-only CSS in `frontend/src/index.css` (`@media print`: everything
  hides except `#print-invoice`). No paid library — the button just calls
  `window.print()`.
- **Print Invoice** button on the Admin order detail and on every order
  card in the customer Account page (Account renders one print-only
  invoice for the selected order).

### 5. Finance reports UI (new Reports tab in Admin)

Visible to Super Admin and Store Manager (the backend report endpoints
require Store Manager; Super Admin bypasses). Controls: group by
daily/weekly/monthly, from/to date inputs, Load, **Export CSV**.

- Calls the existing `GET /api/admin/reports/sales` and renders: summary
  cards (gross revenue, orders, delivered revenue, discounts, delivery
  charges, refunds, estimated gross profit), payment-method breakdown
  (Recharts bar chart + table), top products, and a per-period sales table.
- **Profit note is explicit:** revenue is what customers paid; profit is
  revenue minus product cost, and when any delivered line has no cost
  price the report says the profit figure is incomplete (it counts only
  known-cost lines) instead of silently showing a wrong number.
- **Export CSV** calls the existing `GET /api/admin/reports/export.csv`
  and downloads the file. In demo mode the same CSV is built locally from
  the sample orders, and the report figures are computed from them with
  the same definitions (non-cancelled revenue, profit only from known
  costs), labelled as demo.

### 6. Newsletter

- New public route `backend/routes/newsletter.js`, mounted at
  `POST /api/newsletter` in `server.js`: email validated
  (express-validator), duplicate-safe — subscribing twice returns success
  with "already subscribed", a previously unsubscribed address is
  re-activated. No email is sent; it only stores the subscriber.
- New `GET /api/admin/newsletter` (staff only) + subscriber list in the
  Reports tab (and the count in the Customers tab).
- The Footer subscribe form now POSTs to the endpoint via the context
  `subscribe()` (now async); if the API is unreachable it falls back to
  the device-local list with an honest message. The old
  "newsletter endpoint is Phase 5" note in Admin is gone.

### 7. Mock payment verification

- Checkout: choosing Online payment shows a **TEST MODE — no real money
  will be charged** box with the test card (`4242 4242 4242 4242`,
  expiry 12/30, CVC 123). Placing an online order first runs a simulated
  2-second gateway verification ("Verifying payment… (test mode)") and
  shows "Payment verified (mock sandbox)" before the order is placed; COD
  skips the step. The confirmation screen states the mock verification.
  No real gateway, key or account was added.
- Admin order detail shows the payment verification status: the mock
  reference (`MOCK-FF-…`, labelled test mode) when present, "Cash
  collected on delivery" for a Paid COD order, or "payment due on
  delivery" for a Pending COD order. `StoreContext.mapOrder` now also
  carries `payments`, `paymentRef` and `refundAmount` from order detail.

## Verified in this phase

- Backend `node --check` passes on all touched files (`routes/admin.js`,
  `routes/orders.js`, `routes/newsletter.js`, `server.js`).
- Backend `npm test` — all 11 pricing checks passed (unchanged).
- Frontend `npm run build` passes (802 kB JS, same pre-existing
  chunk-size warning as Phases 1–4 — code-splitting is a Phase 6 item).
- Live backend smoke test (no SQL Server here, as in Phases 1–4):
  `GET /api/health` → **200**; `GET /api/admin/inventory`,
  `/inventory/transactions`, `/inventory/low-stock`,
  `/admin/newsletter`, `GET /api/admin/reports/sales` without a token →
  **401**; `POST /api/admin/inventory/adjust` without/with a bad token →
  **401**; `POST /api/newsletter` with a bad email → **400** with the
  exact validation error; with a valid email → safe **500 JSON** (DB
  unreachable — the route is mounted, not 404).
- `vite preview` serves the production build: `/`, `/admin`, `/account`,
  `/checkout` all → **200**.

## What is NOT yet built / still needs a live database to verify

- **No SQL Server instance was available here**, so the new endpoints
  have not been exercised end-to-end against real data: the inventory
  adjust transaction (including the below-zero rejection), the movement
  ledger rows written by checkout/cancel/return, the refund
  `PaymentStatus` sync, the newsletter insert/duplicate paths, the
  reports figures and the CSV download all need the live-DB test below
  before they can be called proven. Until then they return the safe
  401/500s above when the DB is down.
- Phase 6 remains: end-to-end testing of the 11 workflows in the brief,
  security review, performance pass (incl. the chunk-size warning).
- Known seed inconsistency from Phase 2 still stands (cached
  `Customers.TotalOrders/TotalSpent` in `seed.sql` vs live aggregates).

## How to test (after SQL Server + schema + seed + migration 002)

```bash
# 1. SQL Server Express (free): run database/schema.sql, database/seed.sql,
#    then database/migrations/002-add-idempotency-key.sql
# 2. Backend: cd backend && npm install && cp .env.example .env  # DB_* + JWT_SECRET
#    npm run dev   # http://localhost:5000
# 3. Frontend: cd frontend && npm install && npm run dev         # http://localhost:5173
# The demo-mode banner must DISAPPEAR.
```

Logged in as **admin@fashionflow.pk / demo password (see local setup notes / change immediately)** (Super Admin):

1. **Inventory** — Admin > Inventory lists every variant with SKU/size/
   colour/stock and Low/Out badges. Adjust a variant: +10 with reason
   "New delivery" — stock rises by 10 and a StockIn row appears in the
   movement history with the reason and stock-after. Remove more than is
   in stock — it must be rejected and the stock must not change. Place a
   customer order and check a Sale row appears; cancel it and check a
   Return row appears and stock is restored exactly once.
2. **Returns & refunds** — move an order to Delivered, then click
   **Return & refund** in its detail: status becomes Returned, stock is
   restored, and the detail shows "Refund: Rs <total> — payment status
   Refunded". A COD order that was never Paid must show no refund.
3. **Invoice** — in Admin order detail and in Account > My orders, click
   **Print invoice**: the print dialog must show only the clean invoice
   (store header, order number/date, customer, items with size/colour/
   SKU, subtotal/discount/delivery/tax/total, payment method).
4. **Reports** — Admin > Reports: pick group Daily/Weekly/Monthly and a
   date range, Load. Cards, payment breakdown chart, top products and the
   per-period table must match the database. Click **Export CSV** — a
   `fashionflow-orders-<from>-to-<to>.csv` file must download with one
   row per order. Set a product's cost price to empty, place + deliver an
   order for it, reload the report: the profit note must say the figure
   is incomplete.
5. **Newsletter** — subscribe from the site footer with a new email
   (check `NewsletterSubscribers` has the row); subscribe again with the
   same email — it must say "already subscribed" and not create a second
   row. Admin > Reports shows the subscriber list.
6. **Mock payment** — at checkout choose Online payment: the TEST MODE
   box with card 4242… must show; placing the order pauses ~2s on
   "Verifying payment… (test mode)" and then confirms with the mock
   verification note. In Admin order detail the payment line must show
   the `MOCK-FF-…` reference labelled test mode. No real money moves.
7. **Roles** — log in as **inventory@fashionflow.pk / demo password (see local setup notes / change immediately)**:
   the Inventory tab is visible and adjustments work; the Reports tab is
   not visible. Log in as **orders@fashionflow.pk / demo password (see local setup notes / change immediately)**: neither
   tab is visible (403 from the API if called directly).

## Decisions / notes

- The inventory adjust endpoint upserts the `Inventory` mirror row
  (insert when missing) because seed/checkout paths do not guarantee a
  row exists for every variant; `ProductVariants.StockQty` remains the
  source of truth, exactly as in Phase 2.
- `Orders.PaymentStatus` is now kept in sync with `Payments.Status` on
  refund and on COD delivery, because invoices, the admin detail and the
  customer account all read the order row. The `Payments` table is still
  the audit record; the order row is the display copy.
- The demo-mode report/CSV/inventory paths deliberately reuse the
  server's definitions (non-cancelled revenue, profit only from known
  costs) so the numbers mean the same thing in both modes.
- The mock verification is a UI simulation only: the backend still marks
  an Online payment `Paid` at checkout with a `MOCK-` reference (Phase 2
  behaviour). A real gateway must verify server-side (webhook +
  signature) before marking paid — that is a production integration,
  not a Phase 5 item.
