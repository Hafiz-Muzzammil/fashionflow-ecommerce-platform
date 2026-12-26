# FashionFlow Architecture

## 1. Overview

Three-tier full-stack app. The frontend never talks to the database directly;
every read/write goes through the Express REST API, which is the only place
that runs SQL. Prices and totals are computed server-side only.

```
Browser (React + Vite + Tailwind)
        │  HTTPS / JSON, Authorization: Bearer <JWT>
        ▼
Express API (Node.js) — routes / middleware / utils
        │  parameterized queries only (mssql)
        ▼
SQL Server (FashionFlowDB) — 22 tables, FKs, indexes
        │
        └─ Optional: Cloudinary (images, env-gated) · Mock payment (sandbox)
```

## 2. Folder structure

```
backend/
├── server.js                 # entry: express app, helmet, CORS, rate limit, routes, error handler
├── package.json
├── .env.example              # no real secrets
├── config/db.js              # mssql connection pool (singleton), getPool()
├── middleware/
│   ├── auth.js               # authenticateToken — verifies JWT, attaches req.user
│   ├── roles.js              # authorizeRoles(...roles), authorizePermissions(...)
│   └── errorHandler.js       # central error handler, never leaks stack in prod
├── utils/
│   ├── pricing.js            # server-side cart/order totals, coupon + delivery math
│   └── validators.js         # express-validator chains shared by routes
└── routes/
    ├── auth.js               # POST /register, /login, /me, /change-password
    ├── products.js           # GET /products (search/filter/sort/paginate), GET /:id, POST/PUT/DELETE (admin)
    ├── categories.js         # CRUD for categories
    ├── cart.js               # GET/POST/PUT/DELETE cart + items (customer only)
    ├── orders.js             # POST checkout, GET mine/all, PATCH status, cancel, return
    ├── coupons.js            # validate + admin CRUD
    ├── customers.js          # admin CRM list/detail
    ├── admin.js              # dashboard stats, reports, settings
    └── wishlist.js           # customer wishlist
frontend/
├── vite.config.js            # dev server, proxy /api -> localhost:5000 (optional)
├── tailwind.config.js        # design tokens
├── index.html
└── src/
    ├── main.jsx, App.jsx, index.css
    ├── data/products.js      # local seed catalogue (Phase 1 viewable UI)
    ├── context/StoreContext.jsx  # cart, wishlist, auth (localStorage), toasts
    ├── components/           # Header, Footer, ProductCard, SizeSelector, …
    └── pages/                # Home, Shop, ProductDetail, Cart, Checkout, …
```

## 3. API overview (Phase 2 target — skeletons exist now)

Base: `/api`. All responses are JSON `{ success, data?, message?, error? }`.

| Group | Endpoint | Auth |
|---|---|---|
| Health | `GET /api/health` | public |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/change-password` | public / JWT |
| Products | `GET /api/products?q&category&size&color&minPrice&maxPrice&sort&page&limit`, `GET /api/products/:id`, `POST /api/products`, `PUT /api/products/:id`, `DELETE /api/products/:id` | public GET; admin write |
| Categories | `GET /api/categories`, `POST /api/categories` (admin) | public GET |
| Cart | `GET /api/cart`, `POST /api/cart/items`, `PUT /api/cart/items/:id`, `DELETE /api/cart/items/:id` | customer JWT |
| Orders | `POST /api/orders` (checkout), `GET /api/orders/mine`, `GET /api/orders/:id`, `GET /api/orders` (admin, filter by status), `PATCH /api/orders/:id/status`, `POST /api/orders/:id/cancel`, `POST /api/orders/:id/return` | JWT; admin for all |
| Coupons | `POST /api/coupons/validate`, `GET/POST/PUT/DELETE /api/coupons` (admin) | JWT / admin |
| Customers | `GET /api/customers`, `GET /api/customers/:id` | admin |
| Wishlist | `GET/POST/DELETE /api/wishlist` | customer JWT |
| Admin | `GET /api/admin/dashboard`, `GET /api/admin/reports/sales?from&to`, `GET /api/admin/reports/export.csv` | admin |
| Settings | `GET /api/admin/settings`, `PUT /api/admin/settings` | admin |

Pagination: `?page=1&limit=12`, response includes `total`, `page`, `totalPages`.
Search/filters/sorting are done in SQL (`WHERE` + `ORDER BY` + `OFFSET/FETCH`), not in JS.

## 4. Authentication & roles

- **Register/login:** email + password. Password hashed with bcryptjs
  (10 rounds) — never stored plain. Login returns a JWT (7 days, `JWT_SECRET`).
- **JWT:** `Authorization: Bearer <token>`. `middleware/auth.js` verifies it
  and sets `req.user = { id, email, role }`. Expired/invalid token → 401.
- **Roles** (stored in `Roles` / `Users.RoleId`, mirrored in `Staff` for employees):

| Role | Access |
|---|---|
| Super Admin | Everything. Can manage staff, roles, settings. |
| Store Manager | Store operations: products, categories, orders, coupons, customers, reports. No staff/role management. |
| Inventory Manager | Products, variants, inventory, stock adjustments, low-stock reports. No orders/finance. |
| Order Manager | Orders (view, confirm, process, ship, deliver, cancel), returns. No product pricing. |
| Customer Support | Customers, orders (view only + status notes), reviews, newsletter. No pricing/inventory. |
| Customer | Storefront only: cart, checkout, own orders, wishlist, reviews, addresses. |

- **Enforcement:** every admin route uses `authenticateToken` +
  `authorizeRoles(...)`. Frontend route guards mirror this but are never the
  real security — the API re-checks on every request.
- **Permissions table:** `Permissions` + `RolePermissions` allow fine-grained
  grants later (e.g. `products.create`); Phase 1 seeds role-level defaults.

## 5. Database — summary

Full DDL in `database/schema.sql` (22 tables). Key design decisions:

- **Variant stock:** `ProductVariants (VariantId, ProductId, Size, Colour, SKU,
  Price, CostPrice, StockQty, IsActive)` — one row per size × colour. Stock
  lives on the variant, never only on the product. `Products.StockQty` is a
  cached sum, maintained by trigger/transaction, never edited directly.
- **Inventory ledger:** `InventoryTransactions` records every stock-in,
  stock-out, adjustment, sale and return with `QuantityChange`, `Reason`,
  `ReferenceType/Id` (OrderId etc.) — the audit trail for reports.
- **Orders are immutable snapshots:** `OrderItems` stores `UnitPrice`,
  `ProductName`, `Size`, `Colour` at purchase time, so later price edits do
  not rewrite history.
- **Status history:** `OrderStatusHistory (OrderId, OldStatus, NewStatus,
  ChangedBy, ChangedAt, Notes)` — every transition is logged.
- **Money:** `DECIMAL(10,2)` everywhere; currency is a setting (`PKR`), not
  hardcoded in code.
- **Soft delete:** products/customers use `IsActive` / `IsDeleted` flags where
  history matters (orders keep working after a product is unpublished).

## 6. Security rules

1. **Server-side pricing (critical):** checkout accepts only
   `variantId + quantity + couponCode + addressId`. The server re-reads
   variant price/stock, validates the coupon (expiry, min order, usage limit),
   applies delivery rules from `StoreSettings`, and computes the total.
   Any `price` / `total` sent by the frontend is ignored. See `utils/pricing.js`.
2. **No double stock deduction:** checkout runs in a single SQL transaction
   with `UPDLOCK` on the variant rows; stock is checked and decremented
   atomically. Payment retries reuse the same order (idempotency key) and do
   not re-deduct. Returns add stock back once, via a ledger entry.
3. **Parameterized queries only:** all SQL uses `request.input(...)`. No
   string concatenation of user input into SQL — ever.
4. **Validation:** express-validator on every write route (email format,
   password length ≥ 8, quantity ≥ 1, price ≥ 0, enum status values).
5. **Rate limiting:** 100 req / 15 min per IP globally; 5 login attempts /
   15 min per IP on `/api/auth/login`.
6. **Headers/CORS:** helmet; CORS allow-list from `CORS_ORIGIN` (default
   `http://localhost:5173`); no wildcard in production.
7. **Error handling:** central handler returns `{ success:false, message }`
   with safe messages; stack traces only in development logs.
8. **Payments:** COD is the default. The mock gateway never touches real
   money; a real gateway must verify the payment server-side (webhook +
   signature) before marking an order paid — never trust a frontend callback.

## 7. Orders — state machine

```
Pending → Confirmed → Processing → Shipped → Delivered
   │            │             │
   └─ Cancelled (only from Pending/Confirmed/Processing)
Delivered → Returned (within return window, admin approves)
```

- Only forward transitions (plus Cancelled/Returned) are allowed; the API
  rejects anything else with 400. Every transition writes a row to
  `OrderStatusHistory`.
- Cancelling a Pending/Confirmed order restores variant stock once via the
  inventory ledger.

## 8. Frontend state

- `StoreContext` (React Context + localStorage): cart, wishlist, auth token,
  toasts. Cart items are keyed by `variantId` so the same product in two
  sizes is two lines.
- Axios instance (`src/lib/api.js` in Phase 3) will attach the JWT and point
  at `VITE_API_URL`. Phase 1 uses local data so the UI is viewable offline.
- Routing: public shop routes + `/account/*` (customer guard) + `/admin/*`
  (admin guard). Guards check the stored role; the API is the authority.

## 9. Deployment notes (free)

- Frontend: Vercel / Netlify free tier (static build).
- Backend: Render / Railway free tier, or a VPS; needs Node 20+ and access
  to SQL Server (Express on a Windows VM, or SQL Server Docker image).
- Images: local `/images` in dev; Cloudinary free tier in production (only
  if the client creates a free account — never required for Phase 1).
- No step in this architecture requires a paid account.
