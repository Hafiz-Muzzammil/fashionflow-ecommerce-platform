# FashionFlow — Phase 3 Report (Frontend wired to real APIs)

**Date:** 11 December 2026 · **Status:** Phase 3 complete (code) — live-DB end-to-end testing still pending
**Cost so far:** Rs 0 — no paid service, account or package was used.

Phase 1 design tokens/colours and Phase 2 backend route signatures are
untouched. No backend route changed behaviour; two minimal additions were
made (addresses/profile in `auth.js`, a new `reviews.js` router) because
those endpoints did not exist.

## How the two modes work

On boot the app probes `GET /api/health` (3 s timeout):

- **API mode** (`apiMode === true`): the catalogue, cart, wishlist,
  orders, coupons, addresses and checkout all go through the API.
  The JWT is stored as `ff-token` in localStorage and sent as
  `Authorization: Bearer <token>` on every call.
- **Demo mode** (`apiMode === false`): the API did not answer, so the
  storefront runs on the local seed data exactly as in Phase 1, and a
  slim banner under the header says so honestly: *"Demo mode — API not
  connected. Showing sample data; logins, orders and stock are stored on
  this device only."* Nothing is ever faked as a live order. Login and
  Register pages show the same note in demo mode.

## What was built

### API layer — `frontend/src/api/` (new)
- `client.js` — Axios instance, `baseURL` from `VITE_API_URL` (default
  `http://localhost:5000/api`), 10 s timeout, JWT attached from
  localStorage, **401 → token cleared + redirect to `/login`**,
  `apiErrorMessage()` turns any failure into one readable message
  (never a stack trace).
- Wrappers, one per backend router: `auth.js` (login/register/me/
  change-password/profile/addresses), `products.js` (list/detail/
  categories), `cart.js`, `orders.js` (create with idempotency header,
  mine/get/staff list/cancel/status/return), `coupons.js` (validate +
  admin CRUD), `wishlist.js`, `customers.js` (staff CRM), `admin.js`
  (dashboard, sales report, CSV export as Blob, settings), `reviews.js`.
- `frontend/.env.example` — `VITE_API_URL=http://localhost:5000/api`.

### StoreContext — `frontend/src/context/StoreContext.jsx` (rewritten)
- **API rows are normalised** from PascalCase (`ProductId`, `BasePrice`,
  `AverageRating`) to the seed shape every page already uses
  (`{ id, name, price, variants: [{ id, size, colour, hex, sku, price,
  stock }] }`), so no page needs to know which mode it is in.
  `getVariant` now compares ids as strings (API ids are numbers, seed
  ids are strings like `1-BLK-M`).
- **Products:** `GET /api/products?limit=48`, then each product is
  enriched with `GET /api/products/:id` (variants + full image set),
  because the list rows carry no variants — size/colour filters,
  quick-add and the admin low-stock table depend on them.
  `ensureProductDetail(id)` lazy-loads one product's detail (used by
  ProductDetail and by cart lines).
- **Auth:** `login(email, password)` and `register({ fullName, email,
  phone, password })` are now async and return `{ ok, message, user }`.
  API mode calls the real endpoints (register returns capital-key user
  `{ UserId, Email, RoleName, CustomerId }`, login returns
  `{ userId, fullName, email, role, customerId }` — both normalised);
  on success the token is stored and the account's cart/wishlist/orders/
  addresses are loaded. Session restore on boot: `GET /auth/me`
  validates the stored token against the stored user. Demo mode keeps
  the Phase 1 demo accounts plus device-local registered accounts
  (`ff-local-users`) and the `ff-password-*` override, so password
  change keeps working offline.
- **Cart:** API mode + logged-in customer → `POST /cart/items`,
  `PUT /cart/items/:cartItemId`, `DELETE /cart/items/:id`, `DELETE
  /cart`; the server's full cart is the source of truth and cart lines
  carry the server price. Guests keep a device-local cart; staff
  accounts get an honest "Staff accounts cannot shop" toast.
- **Wishlist:** API toggle (`POST /api/wishlist`) with the server's
  updated list; guests stay local.
- **Coupons:** `applyCoupon` is now async. API mode validates via
  `POST /api/coupons/validate` (server checks the real cart subtotal);
  it requires a logged-in customer. Demo mode keeps the local rules.
- **Checkout:** `placeOrder` is now async and returns `{ order }` or
  `{ error }` — never a fake order. API mode sends only variantIds +
  quantities + coupon code + shipping info with an
  `X-Idempotency-Key: crypto.randomUUID()` header; the backend
  recomputes totals and deducts stock in one transaction. After a
  successful API order the catalogue is refreshed (stock changed).
  API mode requires a logged-in customer (Checkout shows a login gate).
- **Orders:** `fetchOrders()` loads `GET /orders/mine` for customers
  and the staff `GET /orders` list for staff, then enriches the first
  20 rows with `GET /orders/:id` so items + `OrderStatusHistory` are
  available (the list rows carry neither). `updateOrderStatus` uses
  `POST /orders/:id/cancel` for customer cancels and
  `PUT /orders/:id/status` for staff transitions; the server's state
  machine is the authority. Demo mode keeps the local status logic
  with stock restore on cancel.
- **Addresses / profile / password:** `addAddress / updateAddress /
  deleteAddress / setDefaultAddress / fetchAddresses`, `updateProfile`,
  `changePassword` — API when up, device-local (`ff-addresses`) in
  demo mode.
- **Reviews:** `hasPurchased(productId)` (Delivered order containing
  the product) and `submitReview()` (sends the delivered order's id so
  the backend can verify the purchase).
- `subscribe` (newsletter) is still device-local — there is no backend
  newsletter endpoint yet; it is not presented as a server subscription.

### Pages
- `pages/Register.jsx` (new) — name / email / phone / password /
  confirm, PK mobile + email + min-8-password validation, calls
  `register()` then auto-logs in and goes to `/account`. Route
  `/register` added in `App.jsx`; the Phase 1 "registration deferred"
  note is removed from Login.
- `pages/Login.jsx` — async API login via context, error from the API
  shown as-is, demo one-click fill kept (seed accounts exist in the DB
  too, when the seed was loaded).
- `pages/Account.jsx` — new **My addresses** tab (add/edit/delete/set
  default, validated); **orders** tab now renders the
  `OrderStatusHistory` tracking timeline when the API provides it, and
  cancel is limited to Pending/Confirmed (the server rule); profile
  save and password change go through the API in live mode. In API
  mode orders are not filtered by name (`/mine` already scopes them).
- `pages/ProductDetail.jsx` — loads the product detail (variants) on
  open in API mode; reviews section fetches approved reviews from
  `GET /reviews/product/:id`; a review form (clickable stars, title,
  comment) appears only for a logged-in customer who has a Delivered
  order with this product, and submits via `submitReview()`. In API
  mode with no approved reviews it says so instead of showing the
  seed quotes.
- `pages/Checkout.jsx` — async submit with a "Placing order…" state
  and real server errors shown; saved-address picker pre-fills the
  form and passes `addressId`; login gate in API mode.
- `pages/Cart.jsx` — coupon apply is now async (server validation).
- `pages/Shop.jsx` + `pages/Home.jsx` — products now come from
  `StoreContext` instead of the static seed import (they previously
  ignored the API entirely). Shop size/colour filters skip products
  whose variants have not loaded yet, so nothing is hidden by a
  request still in flight. Categories are still the static list
  (the API category list is not wired into the filter UI yet).
- `App.jsx` — `/register` route + the demo-mode banner (see above).

### Backend additions (minimal, no route signature changed)
- `backend/routes/reviews.js` (new) + mounted at `/api/reviews` in
  `server.js`: `GET /reviews/product/:productId` (approved only, with
  reviewer name) and `POST /reviews` (customer only; rating 1–5;
  **purchase check server-side** — a Delivered order of this customer
  containing the product must exist, or the given `orderId` must be
  such an order; stored `IsApproved = 0` until an admin approves).
- `backend/routes/auth.js` — `PUT /auth/profile` (own name/phone,
  Users + Customers) and Addresses CRUD: `GET /auth/addresses`,
  `POST /auth/addresses`, `PUT /auth/addresses/:id`,
  `DELETE /auth/addresses/:id`. All parameterized, all ownership-
  checked via the resolved CustomerId; setting a default clears the
  old default. No existing auth handler was changed.

## Verified in this phase
- Frontend `npm install` OK; **`npm run build` passes** (same
  pre-existing chunk-size warning as Phase 1/2 — 725 kB JS, mostly
  Recharts; code-splitting is a Phase 6 item).
- `node --check` passes on all 12 backend files touched or re-checked
  (server, auth, reviews, cart, orders, coupons, wishlist, customers,
  admin, products, helpers, pricing).
- Backend `npm test` — all 11 pricing checks passed (unchanged).
- Live backend smoke test (no SQL Server in this environment, as in
  Phases 1–2): `GET /api/health` → **200**; `GET /api/cart` and
  `GET /api/auth/addresses` without a token → **401**;
  `POST /api/auth/register` with a bad body → **400** with the exact
  validation errors; `GET /api/reviews/product/1` → **500** (safe JSON,
  DB unreachable — the route is mounted, not 404); unknown route → **404**.
- `vite preview` serves the production build: `/`, `/shop`,
  `/register` all → **200**.

## What still uses demo fallback / is NOT yet wired
- **No SQL Server instance was available here**, so the API path has
  not been exercised end-to-end against real data. The health probe,
  catalogue load, login, cart, checkout and order flows need the
  live-DB test below before they can be called proven. If the API is
  up but the DB is down, the catalogue load fails and the storefront
  keeps showing sample products with a toast saying so.
- **Guest-cart merge is NOT implemented** (Phase 1 decision, kept):
  a guest's device-local cart is replaced by the server cart on login.
  So a guest who adds items, then logs in at checkout, starts from
  their (usually empty) account cart. Log in before adding items, or
  implement the merge in a later phase.
- **Admin dashboard is still computed locally** (Phase 1/2 code) —
  `adminApi.dashboard()` exists but the Admin page does not call it
  yet. That is Phase 4. The Admin orders tab does now show real staff
  orders (with items/history) when the API is connected, because it
  reads `orders` from the context.
- **Newsletter subscribe is device-local** (no backend endpoint).
- Categories in the Shop filter are the static list, not
  `GET /api/categories`. Product rating/review counts come from
  `Products.AverageRating/ReviewCount`, which the review endpoint
  does not update yet (no approved-review aggregation) — Phase 4/5.
- Chunk-size warning grew 633 kB → 725 kB (added code + same
  Recharts bundle); code-splitting is a Phase 6 optimisation.
- Known seed inconsistency from Phase 2 still stands (cached
  `Customers.TotalOrders/TotalSpent` in `seed.sql` vs live aggregates).

## How to test

### A. Demo mode (no backend — what was verified here)
```bash
cd frontend && npm install && npm run build
npx vite preview --port 4173   # or: npm run dev
# Open http://localhost:4173 — the "Demo mode — API not connected" banner
# shows. Shop, product page, cart, coupons (WELCOME10), demo login
# (customer@fashionflow.pk / demo password (see local setup notes / change immediately)), register (device-local),
# account addresses, checkout (local order number) all work offline.
```

### B. API mode (needs SQL Server + schema + seed + migration 002)
```bash
# 1. SQL Server Express (free): run database/schema.sql, database/seed.sql,
#    then database/migrations/002-add-idempotency-key.sql
# 2. Backend:
cd backend && npm install && cp .env.example .env   # set DB_* + JWT_SECRET
npm run dev                                          # http://localhost:5000
# 3. Frontend (leave VITE_API_URL unset — the default points at :5000 — or
#    copy frontend/.env.example to frontend/.env):
cd frontend && npm install && npm run dev            # http://localhost:5173
# The demo-mode banner must DISAPPEAR. Then:
#  - Home/Shop show the 24 seeded products with live prices/stock.
#  - Log in as customer@fashionflow.pk / demo password (see local setup notes / change immediately).
#  - Add a variant to the cart, apply WELCOME10 (server-validated),
#    check out with COD — the order number comes from the server and
#    the variant stock drops by the ordered quantity.
#  - Place the same order again with the same tab open is impossible
#    (new idempotency key each time); replay via curl with the same
#    X-Idempotency-Key returns "duplicate": true (see PHASE2-REPORT).
#  - Account > My orders shows the order with its status timeline;
#    cancel it while Pending — stock is restored.
#  - Account > My addresses: add/edit/set-default/delete an address,
#    then pick it at checkout.
#  - Register a new account at /register — it must log you in at once.
#  - Product 1 (Classic White Cotton Shirt): after a Delivered order
#    containing it, the review form appears on its page; submit a
#    review — it is stored unapproved (check the Reviews table).
#  - Log in as admin@fashionflow.pk / demo password (see local setup notes / change immediately) — Admin > Orders shows
#    the real orders with items; status buttons move them through the
#    state machine.
#  - Stop the backend and reload: the demo-mode banner returns and the
#    storefront keeps working on sample data.
```
