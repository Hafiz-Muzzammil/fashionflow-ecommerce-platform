# FashionFlow — Phase 6 Report (Testing, security, bug fixing, optimisation)

**Date:** 11 December 2026 · **Status:** Phase 6 complete (code) — live-DB
end-to-end testing still pending
**Cost so far:** Rs 0 — no paid service, account or package was used.

This phase changed no design tokens, no colours and no route behaviour
except the three small fixes listed below. Its job was to audit Phases
1–5, fix what was fixable without a database, prove what could be proven
here, and write down honestly what still needs a live SQL Server.

## 1. What was fixed

### 1.1 Code-splitting — the 800 kB chunk warning is gone

`frontend/src/App.jsx`: the Admin page is now loaded with
`React.lazy()` + `<Suspense>` (with a "Loading…" fallback). Admin was
the only page importing Recharts, so Recharts now ships in its own
on-demand chunk instead of the main bundle.

| Bundle | Before (Phase 5) | After (Phase 6) |
|---|---|---|
| Main JS chunk | 802.65 kB (warning) | **341.74 kB** |
| Admin chunk (lazy, `/admin` only) | — (bundled in main) | 461.11 kB |
| CSS | 22.64 kB | 22.64 kB (unchanged) |

`npm run build` now passes **with no chunk-size warning**. Shoppers never
download the dashboard charts; staff download the Admin chunk once when
they open `/admin` (verified: the chunk serves 200 from `vite preview`).

### 1.2 Seed inconsistency fixed (the known issue from Phases 2–5)

`database/seed.sql`: the cached `Customers.TotalOrders / TotalSpent`
values did not match the four seeded orders. They now match exactly what
the checkout / cancel / return code maintains
(`backend/routes/orders.js`): TotalOrders = count of non-cancelled
orders; TotalSpent = sum of TotalAmount of non-cancelled, non-returned
orders.

| Customer | Before (wrong) | After (correct) | Seeded orders |
|---|---|---|---|
| Demo Customer (1) | 2 / 7497 | **1 / 5998** | 1 Delivered, Rs 5998 |
| Fatima Noor (2) | 3 / 12450 | **1 / 4699** | 1 Shipped, Rs 4699 |
| Ahmed Raza (3) | 1 / 2999 | **1 / 4199** | 1 Pending, Rs 4199 |
| Maryam Siddiqui (4) | 2 / 8998 | **1 / 6298** | 1 Delivered, Rs 6298 |
| Hassan Javed (5) | 0 / 0 | 0 / 0 (unchanged) | none |

A recompute query is now written as a comment above the `INSERT` in
`seed.sql`, so the values can be re-derived any time the seeded orders
change. Seed syntax was not broken — the file was edited only in the
values and the comment block.

**Related inconsistency, NOT silently changed:** `GET /api/customers`
computes `TotalSpent` from **Delivered orders only** (live SQL
aggregates), while the cached column counts **all live (non-cancelled,
non-returned) orders**. Both definitions are defensible, but they disagree
(e.g. Fatima Noor: cached 4699 vs CRM aggregate 0). The CRM list is the
authority in the UI; the cached column is what checkout maintains. A
future change should pick one definition and use it in both places —
do not "fix" it by editing one side alone.

### 1.3 Global rate limit raised (100 → 300 / 15 min)

`backend/server.js`: the global limiter was 100 requests / 15 min per IP.
The storefront legitimately bursts past that on a single shop visit,
because the catalogue is enriched with one detail call per product
(Phase 3: list + up to 48 detail calls). A real shopper could have been
throttled on their second page load. Raised to 300 / 15 min with a
comment explaining why. Auth routes keep their own stricter 5-attempt
login limit (`routes/auth.js`), unchanged.

### 1.4 Stale comment fixed

`backend/routes/categories.js`: the header claimed "admin create/update"
and carried a "TODO Phase 4: full CRUD" note, but only `POST` (create)
exists. The comment now says so plainly. No endpoint was added in a
testing phase — category update/delete remain a known gap (see §5).

## 2. Bug sweep — what was checked

- **Frontend build:** `npm run build` passes; `vite preview` serves
  every route with 200: `/`, `/shop`, `/product/1`, `/cart`, `/checkout`,
  `/login`, `/register`, `/account`, `/admin`.
- **Backend syntax:** `node --check` passes on all 19 backend files
  (`server.js`, `config/db.js`, `middleware/*`, `utils/*`, `routes/*`,
  `test-pricing.js`).
- **Tests:** `npm test` — **all 11 pricing checks passed** (unchanged).
- **Routes:** every `<Route>` in `App.jsx` resolves (`/`, `/shop`,
  `/product/:id`, `/cart`, `/checkout`, `/login`, `/register`,
  `/account`, `/account/wishlist`, `/admin`, `/admin/*`, `*` → Home).
  Every `<Link>` in the app points at one of those routes — no dead links
  found.
- **Buttons:** grep for no-op handlers (`=> {}`, `TODO`, `alert(`) across
  `frontend/src` found none. Every button in Admin (89 `onClick`/
  `onSubmit`/`onChange` handlers), Checkout and Account is wired to a
  context method or an API call; failures surface the server's message
  instead of pretending success.
- **Live backend smoke test (no SQL Server here, as in Phases 1–5):**

  | Check | Result |
  |---|---|
  | `GET /api/health` | **200** |
  | `GET /api/admin/dashboard` (no token) | **401** |
  | `GET /api/admin/inventory` (no token) | **401** |
  | `GET /api/cart` (no token) | **401** |
  | `GET /api/products` (DB down) | **500 safe JSON** (no crash, no stack leak) |
  | Unknown route | **404** |
  | `POST /api/newsletter` bad email | **400** + exact validation error |
  | `POST /api/auth/login` bad body | **400** |

## 3. Security review

Method: read every route/middleware/util file; grepped for string-built
SQL, hardcoded secrets, and client-trusted totals.

| Check | Result |
|---|---|
| Parameterized queries | **Pass.** All SQL uses `request.input(...)`. The only `${...}` interpolations inside `.query()` strings are fixed server-side constants: the sort-order map (`products.js`, fixed keys with a safe default), the report grouping map (`admin.js` `GROUPINGS`, validated by `parseReportParams` with fallback `'daily'`), the `AGGREGATES`/`NON_CANCELLED` constant fragments, and `whereSql` builders whose fragments are fixed strings (`'t.VariantId = @variantId'`, `'o.OrderStatus = @status'`, …) — user values only ever enter via `.input()`. The inventory `type` filter is allow-listed against `TX_TYPES` before use. |
| JWT on protected routes | **Pass.** `authenticateToken` is applied at router level on `admin`, `cart`, `orders`, `wishlist`, `customers`, and per-route on `auth` (protected handlers), `products` (writes), `categories` (create), `coupons`, `reviews`. The only public routes are health, public product/category reads, review reads, register/login, and the newsletter subscribe (email-validated, duplicate-safe). |
| Role guards on admin routes | **Pass.** `authorizeRoles` / `authorizeStaff` on every admin route; Super Admin bypass is by design. Frontend tab-hiding mirrors the backend role lists but is UX only — the API re-checks. Verified by the 401s above; 403 paths were read, not executed (no token could be minted without a DB). |
| Secrets in code | **Pass, with one note.** No hardcoded passwords, JWT secrets, API keys or cloud credentials exist in `backend/`, `frontend/src/` or `database/` (grep clean; the only match was a password-length validation message). The local dev `backend/.env` holds a generated 52-char JWT secret and the literal placeholder DB password from the old `.env.example` — it is git-ignored (`.gitignore` lists `.env`) and **excluded from the delivery zip**. The client must set a real DB password and generate their own JWT secret before any real use (see §6). Demo login passwords are not printed in this deploy copy (see local setup notes); the seed creates the demo accounts so first login is possible, and they must be changed immediately. |
| CORS | **Pass.** Single origin from `CORS_ORIGIN` (default `http://localhost:5173`), `credentials: true`. No wildcard. |
| Rate limiting | **Pass (after fix).** Global 300/15 min (see §1.3); login 5 attempts; JSON body limit 1 MB. |
| Helmet | **Pass.** `helmet()` is the first middleware in `server.js`. |
| Server-side pricing | **Pass.** `POST /api/orders` re-reads variant prices/stock from the DB under `UPDLOCK, ROWLOCK`, validates the coupon against the real subtotal, and computes totals in `utils/pricing.js`. No `req.body` total/subtotal/discount is read anywhere in `orders.js` or `cart.js` (grep clean). Pricing maths is unit-tested 11/11. |
| Payment verification | **Mock only, by design.** Online payments are a sandbox simulation (`MOCK-` reference, test card, "TEST MODE" UI). A real gateway must verify server-side (webhook + signature) before marking paid — that is a production integration, not part of this delivery. |
| Uploads | **Pass (read, not executed).** `POST /api/admin/upload` (staff only): image MIME filter, 5 MB limit, server-generated filenames, served statically from `backend/uploads/images/`. |

## 4. The 11-workflow test checklist

`docs/TESTING.md` is the step-by-step manual script for the 11 workflows
from the brief (admin creates product → adds variants/stock → customer
registers/logs in → browses → selects size/colour → adds to cart → places
order → admin processes order → inventory updates → customer tracks order
→ admin checks analytics). Each step is marked **code-verified** or
**needs live DB** — nothing is claimed as live-tested that was not.

Summary of the marks: the pricing maths (11/11), the build, the route
guards (401s), the validation errors (400s) and the syntax checks are
code-verified here. **Every workflow's happy path against real data is
"needs live DB"** — no SQL Server instance exists in this environment,
so checkout, stock deduction, idempotency replay, status transitions,
refunds, dashboard aggregates and the CSV export have been read and
reasoned about, not executed.

## 5. Known limitations (unchanged from Phases 1–5, plus Phase 6 notes)

1. **No live-DB testing.** The single biggest caveat. `schema.sql`,
   `seed.sql` and migration `002` are written but have never been executed
   against a real SQL Server. The first run on the client's machine must
   follow `docs/TESTING.md` step by step.
2. **No automated end-to-end tests.** Testing is the manual script in
   `docs/TESTING.md` (no Playwright/Cypress suite).
3. **Guest-cart merge is not implemented** (Phase 3 decision): a guest's
   device-local cart is replaced by the server cart on login.
4. **Category update/delete endpoints do not exist** (Admin UI only
   creates categories).
5. **`Products.AverageRating/ReviewCount` are not updated** when a review
   is approved — product cards still show the seed ratings.
6. **Footer policy links** ("Returns & exchange", "Delivery information")
   point at `/account` and `/cart` — there are no dedicated policy pages yet.
7. **Cached vs CRM customer totals disagree** (see §1.2): cached
   `TotalSpent` counts all live orders; the CRM list counts Delivered
   orders only. Pick one definition before presenting the numbers to a
   client as "total spent".
8. **Dashboard has no gross-profit card in API mode** (profit reporting
   lives in the Reports tab, which has it).
9. **Staff creation has no UI** (no endpoint exists by design; staff are
   created by registering a user and assigning the staff role in the DB).
10. **Mock payment only** — no real gateway integration.
11. **Demo-mode fallback:** if the backend is down, the storefront runs
    on sample data and says so in a banner. Never demo the "live" store
    while that banner is visible.

## 6. Run instructions for the client

### Step 1 — Database (SQL Server Express, free)

1. Install **SQL Server 2022 Express** (free) + **SSMS** (free).
   On Linux/macOS, the free SQL Server 2022 Docker image
   (`mcr.microsoft.com/mssql/server:2022-latest`, Developer edition) works.
2. In SSMS, run in this exact order:
   ```sql
   database/schema.sql
   database/seed.sql
   database/migrations/002-add-idempotency-key.sql
   ```
   The migration is required before testing checkout (idempotency key).
3. Verify: `SELECT COUNT(*) FROM Products;` → 24 (before any admin adds
   more). `SELECT CustomerId, TotalOrders, TotalSpent FROM Customers;`
   must show `1/5998, 1/4699, 1/4199, 1/6298, 0/0` (Phase 6 seed fix).

### Step 2 — Backend

```bash
cd backend
npm install
cp .env.example .env
# Edit .env and set:
#   DB_SERVER=localhost            (or localhost\SQLEXPRESS)
#   DB_USER=sa
#   DB_PASSWORD=<your real SQL Server password — NOT the example value>
#   JWT_SECRET=<a long random string — generate with:
#     node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
#   CORS_ORIGIN=http://localhost:5173
npm run dev        # http://localhost:5000 — check GET /api/health → 200
npm test           # must stay 11/11 (no DB needed)
```

### Step 3 — Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
# The "Demo mode — API not connected" banner must DISAPPEAR.
# Leave VITE_API_URL unset (default is http://localhost:5000/api),
# or copy frontend/.env.example to frontend/.env.
```

### Step 4 — Test

Follow `docs/TESTING.md` workflows 1–11 in order. Do the stock checks
in Workflow 9 by hand on the first live run — that is the one place a
silent double-deduction would hide.

### Step 5 — Before showing it to a real store owner

- Change every demo password in `seed.sql` / README (admin, staff,
  customer) and re-seed, or change them in the DB.
- Generate a fresh `JWT_SECRET` (never reuse the dev one in the local
  `.env`, which is not shipped).
- Set a real SQL Server `sa` (or dedicated login) password.
- Decide the `TotalSpent` definition (§1.2) and the footer policy pages
  (§5.6) before presenting CRM numbers or policies as final.

## Files changed in this phase

- `frontend/src/App.jsx` — Admin lazy-loaded (`React.lazy` + `Suspense`).
- `database/seed.sql` — cached customer totals corrected + recompute query
  in a comment.
- `backend/server.js` — global rate limit 100 → 300 / 15 min.
- `backend/routes/categories.js` — stale TODO/header comment corrected.
- `docs/TESTING.md` — new, the 11-workflow manual test script.
- `docs/PHASE6-REPORT.md` — this file.
- `README.md` — status updated to Phase 6 complete (with the live-DB caveat).

## Delivery

`fashionflow-final-2026-12-11.zip` in `~/workspace/fashionflow/` — README,
docs, database, backend (without `node_modules/` and without `.env`) and
frontend (without `node_modules/` and without `dist/`). Verified with
`unzip -l`. A copy is also in the goal folder for download.
