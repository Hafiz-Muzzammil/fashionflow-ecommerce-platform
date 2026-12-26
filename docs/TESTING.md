# FashionFlow — Manual Test Script (11 workflows from the brief)

**Date:** 11 December 2026 · **Phase 6**

Read this file before you believe any "it works" claim in the phase
reports. Every step below says honestly whether it was **code-verified**
(read the code + ran it as far as possible without a database) or
**needs live DB** (cannot be proven until SQL Server Express is running
with `schema.sql` + `seed.sql` + migration `002`).

**Test environment used here (this machine):** no SQL Server instance
exists, so every API call that needs the database returns a safe
`500 JSON` (no crash, no stack leak). What *was* proven here:
`npm run build` passes, `npm test` is 11/11, `node --check` passes on
all backend files, `GET /api/health` → 200, unauthenticated protected
routes → 401, validation failures → 400 with the exact error, unknown
routes → 404, and `vite preview` serves every route with 200.

**Setup (client machine — free):**

```bash
# 1. SQL Server 2022 Express (free) + SSMS (free). In SSMS, run in order:
database/schema.sql
database/seed.sql
database/migrations/002-add-idempotency-key.sql
# 2. Backend:
cd backend && npm install && cp .env.example .env   # set DB_* + a long JWT_SECRET
npm run dev                                          # http://localhost:5000
# 3. Frontend:
cd frontend && npm install && npm run dev            # http://localhost:5173
# The "Demo mode — API not connected" banner must DISAPPEAR.
# If it is still there, the frontend is running on sample data — stop and fix the backend first.
```

Demo logins (seed data — change before production):

| Role | Email | Password |
|---|---|---|
| Super Admin | admin@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Store Manager | manager@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Inventory Manager | inventory@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Order Manager | orders@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Customer Support | support@fashionflow.pk | demo password (see local setup notes / change immediately) |
| Customer | customer@fashionflow.pk | demo password (see local setup notes / change immediately) |

---

## Workflow 1 — Admin creates a product

**Steps**

1. Log in as Super Admin → Admin → Products & stock → Add product.
2. Fill name "Test Winter Kurta", category "Eastern Wear", brand "FashionFlow",
   base price 3499, original price 4499, cost price 1700, description, tick
   Featured.
3. Upload an image file (must appear under `backend/uploads/images/` and
   load at `http://localhost:5000/images/<file>`). Also try a non-image
   file (e.g. `.exe`) — it must be rejected.
4. Save. The product must appear in the shop with the right price.

**Expected:** 201 from `POST /api/products`; product visible in Shop.
**Status: needs live DB.** Code-verified: route exists, is staff-guarded
(`authenticateToken` + `authorizeRoles('Store Manager','Inventory Manager')`),
validates with express-validator, creates product + images + variants in
one transaction, rejects duplicate SKUs (409). The upload MIME filter
(JPEG/PNG/WebP/GIF/AVIF, 5 MB) was read, not executed against a live
upload.

## Workflow 2 — Admin adds product variants and stock

**Steps**

1. In the same Add product form (or Edit on an existing product), add two
   variant rows: `M / Black / SKU TEST-KURTA-BLK-M / price 3499 / stock 10`
   and `L / Black / SKU TEST-KURTA-BLK-L / price 3499 / stock 5`.
2. Try saving with a duplicate SKU — it must be rejected.
3. Save, open the product in the shop: M must show stock 10, L stock 5.
4. Admin → Inventory: both variants listed with SKU/size/colour/stock.
   Adjust M by −3 with reason "Damaged in transit" — stock becomes 7 and
   a StockOut/Adjustment row appears in movement history. Try removing
   more than is in stock — it must be rejected and stock must not change.

**Expected:** variant-level stock, separate per size × colour; below-zero
adjustment rejected (400); every change writes an `InventoryTransactions` row.
**Status: needs live DB.** Code-verified: `POST /api/products` and
`PUT /api/products/:id` upsert variants with SKU/size/colour uniqueness
checks; `POST /api/admin/inventory/adjust` locks the variant row
(`UPDLOCK, ROWLOCK`), computes new stock from the DB, rejects below-zero,
updates the `Inventory` mirror and writes the ledger row — all in one
transaction. The below-zero rejection and the ledger write have not been
executed against real data.

## Workflow 3 — Customer registers and logs in

**Steps**

1. Open `/register`: try a bad email, a short password (< 8 chars), and
   mismatched password confirmation — each must show its validation error.
2. Register a real account (e.g. `test.customer@gmail.com` / a password you choose (min 8 characters)).
   It must log you in at once and take you to `/account`.
3. Log out, log back in with the same credentials. Try a wrong password —
   login must fail with a readable error, not a crash.
4. In Account → Profile, change the password; log out and log in with the
   new password.

**Expected:** register → 201 + JWT; login → 200 + JWT; wrong password → 401.
**Status: needs live DB for the happy path; validation paths code-verified.**
Here (no DB): `POST /api/auth/register` with a bad body → 400 with the
exact validation errors; `POST /api/auth/login` with a bad body → 400.
The bcrypt compare + JWT issue path was read, not executed. Note: login
rate-limits to 5 attempts — wait or restart the backend if you hit it
while testing wrong passwords.

## Workflow 4 — Customer browses products

**Steps**

1. Home: hero, categories, new arrivals, best sellers, lookbook and
   testimonials all render.
2. Shop: search "kurta"; filter category Men, size M, colour Black, price
   max 4000; sort by price (low → high), then by newest. Each must change
   the grid and the result count.
3. Open page 2 of the results (pagination). Open a product from the grid.

**Expected:** filters/sort/pagination are applied server-side
(`GET /api/products?...`); no product is hidden by a request still in flight.
**Status: needs live DB.** Code-verified: the list query binds every filter
to both the count and list queries (Phase 2 bug fix), sort comes from a
fixed server-side map (no user input in `ORDER BY`). The demo-mode Shop
was exercised in the browser build only via `vite preview` returning 200
— the filtering UI against the API has not run.

## Workflow 5 — Customer selects size and colour

**Steps**

1. Open a product with several variants (e.g. Classic White Cotton Shirt).
2. Click a size with stock (e.g. M) — the price and "in stock" line update.
3. Click a size/colour combination that is out of stock — Add to Cart must
   be disabled (or refuse with the available count), and the page must say
   so instead of letting the order through.
4. Open the size guide; check the related-products row and the reviews
   section.

**Expected:** only in-stock variants can be added; out-of-stock variants
are visibly blocked.
**Status: needs live DB for the API path; demo-mode behaviour code-verified.**
The variant buttons, stock text, size-guide modal and related products
are rendered from the normalised product shape in both modes. The
server-side stock guard (`POST /api/cart/items` rejects unavailable /
over-stock quantities with 409) was read, not executed.

## Workflow 6 — Customer adds a product to cart

**Steps**

1. Logged in as the demo customer, add M/Black × 2 of a product from its
   detail page (and once via quick-add on a product card).
2. Open `/cart`: both lines present with size/colour, quantities editable
   (+/−), remove works, subtotal updates.
3. Apply coupon `WELCOME10` — discount must appear and the total must drop
   by the server-validated amount. Apply a bogus code — it must be rejected.
4. Reload the page: the cart must still be there (server-persisted cart).
   Log out and back in: the cart must still be there.

**Expected:** cart persists per logged-in customer in `Carts`/`CartItems`;
coupon discount is computed server-side from DB prices.
**Status: needs live DB.** Code-verified: cart add merges lines, rejects
over-stock (409); `POST /api/coupons/validate` checks existence, active
flag, date window, usage limit and minimum order against the real cart
subtotal. Quantity above stock via `PUT /api/cart/items/:id` is rejected
(1–10, stock-checked). Guest-cart merge is intentionally NOT implemented:
a guest's device-local cart is replaced by the server cart on login.

## Workflow 7 — Customer places an order

**Steps**

1. From the cart, go to checkout. Fill shipping name/phone/address/city/
   postal code (try submitting empty — validation errors must show).
2. Choose **Cash on Delivery**, place the order. Note the order number
   (`FF-YYYYMMDD-NNNN`).
3. Place a second order choosing **Online payment**: the TEST MODE box
   (card `4242 4242 4242 4242`, expiry 12/30, CVC 123) must show; placing
   it pauses ~2 s on "Verifying payment… (test mode)" and confirms with
   the mock-verification note. **No real money moves.**
4. Replay the same checkout with the same `X-Idempotency-Key` header
   (curl, see PHASE2-REPORT §"How to test"): the same order must come back
   with `"duplicate": true` and stock must NOT be deducted a second time.
5. Check the order total equals the server's calculation (subtotal −
   discount + delivery + tax). Never trust a total sent by the browser:
   try sending a forged total in the checkout body — the server must ignore
   it.

**Expected:** one transaction creates order + items + payment + status
history, deducts stock once, increments coupon usage, clears the cart
lines; COD stays `Pending`, mock online is `Paid` with a `MOCK-` ref.
**Status: needs live DB.** Code-verified by reading `POST /api/orders`:
items/prices/stock re-read from the DB under `UPDLOCK, ROWLOCK`, totals
from `utils/pricing.js` (client totals ignored — no `req.body` total is
read anywhere in the route), idempotency replay returns the original
order, any failure rolls the whole transaction back. The pricing maths
itself is unit-tested: `npm test` → **11/11 passed** (no DB needed).
The transaction, the stock deduction and the idempotency replay have not
been executed against real data.

## Workflow 8 — Admin receives and processes the order

**Steps**

1. Log in as Order Manager (`orders@fashionflow.pk` / `demo password (see local setup notes / change immediately)`) →
   Admin → Orders. The new order is listed as Pending. Search it by order
   number.
2. Open View detail: customer, shipping address/phone, items with
   SKU/size/colour, subtotal/discount/delivery/tax/total, coupon, payment
   method + status, and the status history.
3. Move it Pending → Confirmed → Processing → Shipped → Delivered, one
   step at a time. Each step must append a history row with a timestamp.
4. Try an invalid jump (e.g. Pending → Shipped) — it must be rejected
   with 400.
5. Cancel a different Pending order: its status becomes Cancelled.
6. Mark a Delivered order Returned via **Return & refund**: status becomes
   Returned and the detail shows "Refund: Rs \<total\> — payment status
   Refunded". A COD order that was never Paid must show no refund.

**Expected:** the state machine `Pending → Confirmed → Processing →
Shipped → Delivered` (+ `Cancelled`, `Returned`) is enforced server-side;
every change writes `OrderStatusHistory`.
**Status: needs live DB.** Code-verified: `PUT /api/orders/:id/status`
validates the transition against the `TRANSITIONS` map, writes history,
restores stock once on Cancel/Return, refunds a Paid payment and syncs
`Orders.PaymentStatus` with `Payments.Status` (Phase 5 fix). Role check:
Order Manager can change status; Customer Support sees orders read-only
(no status buttons). The transitions have not been executed against real
data.

## Workflow 9 — Inventory updates correctly

**Steps**

1. Before ordering, note a variant's stock in Admin → Inventory.
2. Place a customer order for 2 units of that variant. Stock must drop by
   exactly 2, and a `Sale` row must appear in the movement history.
3. Cancel that order (while Pending). Stock must return to the original
   value, exactly once, with a `Return` ledger row.
4. Deliver an order, then return it: stock is restored once more.
5. In Admin → Inventory → Low stock, variants below the threshold are
   listed lowest-first; out-of-stock variants show the Out badge.

**Expected:** stock moves exactly once per order/cancel/return — never
twice, never zero times.
**Status: needs live DB.** Code-verified: checkout decrements with
`UPDATE ... WHERE StockQty >= @qty` inside the transaction;
cancel/return restore via `restoreStock()` with ledger entries; the
cached `Products.StockQty` is refreshed after each change. Double
deduction is prevented by the idempotency key (Workflow 7, step 4) and
by the guarded update. None of this has run against real data, so the
first live run must check the numbers by hand (steps 2–4 above).

## Workflow 10 — Customer tracks the order

**Steps**

1. Logged in as the customer, open Account → My orders. The order shows
   its current status and (in API mode) the status timeline with
   timestamps.
2. Cancel the order while it is Pending — it must cancel and the stock
   must be restored (Workflow 9). Try cancelling a Shipped order — it
   must be refused (only Pending/Confirmed can be cancelled by the
   customer).
3. In My orders, click **Print invoice** on any order: the print dialog
   must show only the clean invoice (store header, order number/date,
   customer, items with size/colour/SKU, subtotal/discount/delivery/
   tax/total, payment method).
4. Open a Delivered product's page: the review form appears only if you
   have a Delivered order containing it. Submit a review — it is stored
   unapproved (`IsApproved = 0`) until an admin approves it.

**Expected:** tracking timeline from `OrderStatusHistory`; cancel rules
enforced server-side; invoice prints cleanly.
**Status: needs live DB.** Code-verified: `GET /api/orders/mine` scopes
to the owner; `POST /api/orders/:id/cancel` allows only
Pending/Confirmed; the print CSS hides everything except
`#print-invoice`; `POST /api/reviews` verifies the purchase server-side
(a Delivered order of this customer containing the product must exist).
The review-approval aggregation into `Products.AverageRating/ReviewCount`
does not exist yet — ratings shown on product cards still come from the
seed values until an admin approves reviews (known limitation).

## Workflow 11 — Admin checks sales and analytics

**Steps**

1. Log in as Super Admin → Admin → Dashboard. Cards (revenue, orders,
   customers, products, pending, delivered, today, this month), the
   30-day revenue chart, recent orders, best sellers and the low-stock
   list must match the database — compare with
   `GET /api/admin/dashboard` (curl with the admin token).
2. Admin → Reports: pick group Daily/Weekly/Monthly and a date range,
   Load. Cards, payment-method breakdown chart, top products and the
   per-period table must match the database.
3. Click **Export CSV** — a `fashionflow-orders-<from>-to-<to>.csv` file
   must download with one row per order.
4. Check the profit note: revenue is what customers paid; profit is
   revenue minus product cost. Set a product's cost price to empty, place
   + deliver an order for it, reload the report: the profit note must say
   the figure is incomplete (it counts only known-cost lines).
5. Log in as Inventory Manager: the Reports tab must not be visible, and
   calling the reports endpoint directly must return 403.

**Expected:** every number comes from DB aggregates — nothing hardcoded.
**Status: needs live DB.** Code-verified: `GET /api/admin/dashboard`
(totalRevenue = Delivered only; today/monthly sales = non-cancelled;
best sellers = units sold, non-cancelled), `GET /api/admin/reports/sales`
and `/reports/export.csv` (CSV escaping + `Content-Disposition:
attachment`), profit returns `profitIncomplete: true` when any delivered
line lacks a cost. The dashboard and reports have not been compared
against real data. The demo-mode dashboard (API down) computes the same
figures from sample orders and is labelled as demo.

---

## Regression checks (run after any change)

```bash
cd backend && npm test            # must stay 11/11
for f in server.js config/db.js middleware/*.js utils/*.js routes/*.js test-pricing.js; do
  node --check "$f" || echo "FAIL: $f"
done
cd ../frontend && npm run build   # must pass; main chunk must stay < 500 kB
```

Live smoke test (no DB needed — proves the server and its guards, not the data):

```bash
cd backend && npm run dev
curl -s http://localhost:5000/api/health                                  # 200
curl -s http://localhost:5000/api/admin/dashboard                         # 401
curl -s http://localhost:5000/api/cart                                    # 401
curl -s http://localhost:5000/api/products                                # 500 (safe JSON, DB down)
curl -s http://localhost:5000/api/unknown                                 # 404
curl -s -X POST http://localhost:5000/api/newsletter \
  -H 'Content-Type: application/json' -d '{"email":"bad"}'               # 400 + validation error
```

## Known gaps this script does not cover

- No automated end-to-end test suite exists (no Playwright/Cypress);
  this script is manual by design.
- Guest-cart merge is not implemented (guest cart is replaced by the
  server cart on login) — see PHASE3-REPORT.
- Category update/delete endpoints do not exist (Admin UI only creates
  categories).
- `Products.AverageRating/ReviewCount` are not updated when a review is
  approved.
- The footer policy links ("Returns & exchange", "Delivery information")
  point at `/account` and `/cart` — there are no dedicated policy pages yet.
