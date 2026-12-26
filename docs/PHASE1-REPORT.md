# FashionFlow — Phase 1 Report

**Date:** 11 December 2026 · **Status:** Phase 1 complete, Phase 2 started
**Cost so far:** Rs 0 — no paid service, account or package was used.

## What was built

### Docs
- `README.md` — architecture, run instructions, SQL Server setup, env vars, demo logins, no-cost notes.
- `docs/DESIGN-SYSTEM.md` — full design research: Zara (hero), COS (category tiles), Everlane (product cards), ASOS (product page + mobile-first), Reformation (storytelling/lookbook), H&M (nav/offers/footer), Chanel (typography discipline). Colours, type scale, spacing, components, mobile rules, what NOT to do.
- `docs/ARCHITECTURE.md` — folder structure, API overview, auth/roles, DB design decisions, security rules, order state machine, deployment notes (free tiers).

### Database (`database/`)
- `schema.sql` — SQL Server database `FashionFlowDB`, 24 tables (Users, Roles, Permissions, RolePermissions, Staff, Customers, Addresses, Categories, Products, ProductImages, ProductVariants, Inventory, InventoryTransactions, Carts, CartItems, Wishlists, Coupons, NewsletterSubscribers, Orders, OrderItems, Payments, OrderStatusHistory, Reviews, Notifications, StoreSettings). PKs, FKs, CHECK constraints, indexes. Variant stock lives on `ProductVariants` (size × colour, SKU, cost price). Orders store price snapshots.
- `seed.sql` — 6 roles, 15 permissions with role mappings, 6 users (5 staff + 1 customer) with **real bcrypt hashes** of the documented demo passwords, 5 customers, 6 categories + 2 sub-categories, 24 products (PKR), 2 Unsplash images each, 192 variants (2 colours × 4 sizes × 24 products) with varied stock incl. deliberate low/out-of-stock variants, inventory snapshot + ledger, 3 coupons (WELCOME10 10%, FLAT500, EID20 20%), store settings (PKR, delivery Rs 200, free over Rs 5,000, COD on), 4 sample orders with items/payments/status history, reviews, wishlist/cart, notifications.

### Backend (`backend/`) — Node + Express, Phase 2 started
- `server.js` — helmet, CORS allow-list, JSON limit, global rate limit (100/15 min), health check, all route mounts, central error handler.
- `config/db.js` — `mssql` pool singleton (parameterized queries only).
- `middleware/auth.js` — JWT verification; `middleware/roles.js` — `authorizeRoles` (Super Admin bypass) + `authorizeStaff`; `middleware/errorHandler.js` — safe error responses.
- `utils/pricing.js` — server-side totals (subtotal, %/fixed coupon with cap + min order, free-delivery threshold, tax) + profit calc that returns `null` when cost is unknown + order-number generator. **Verified by test:** subtotal 7,497 − 10% (749.70) = 6,747.30 with free delivery; profit 2,998 on the test lines.
- `utils/validators.js` — express-validator chains for register/login/product/cart/coupon.
- `routes/auth.js` — **fully implemented:** register (transaction: Users + Customers), login (5-attempt rate limit, bcrypt compare, JWT), /me, change-password.
- `routes/products.js` — **GET list/detail fully implemented:** search, category, size, colour, price range, featured/bestseller, sorting, pagination in SQL; DELETE unpublishes. POST/PUT are structured 501 skeletons for Phase 4.
- `routes/categories.js` — GET with product counts implemented; POST skeleton.
- `routes/cart.js`, `orders.js`, `coupons.js`, `customers.js`, `wishlist.js`, `admin.js` — structured skeletons with auth/role guards, validation, and implementation notes (checkout transaction, status machine, dashboard aggregates). All return honest 501s, never fake success.
- `.env.example` — no real secrets. A local `.env` was created for dev testing only (dev-only JWT secret).

### Frontend (`frontend/`) — React + Vite + Tailwind, working storefront
- Build verified: `npm run build` succeeds; preview server serves the app.
- Design tokens in `tailwind.config.js` (white/warm neutral/teal `#0F766E`, Inter).
- `src/data/products.js` — 24 products mirroring the seed, 192 variants, coupons, settings, demo users, sample orders; dashboard stats are computed from this data, never hardcoded.
- `src/context/StoreContext.jsx` — cart (variant-keyed, stock-checked), wishlist, auth, coupons, totals, checkout (decrements stock once, generates order number), order status updates (cancel restores stock), newsletter subscribe, toasts. All persisted to localStorage.
- Components: `Header` (search, nav, cart/wishlist counts, mobile menu), `Footer` (working newsletter), `ProductCard` (Everlane hover second image + quick-add), `Toasts`.
- Pages: `Home` (Zara hero, promise strip, COS categories, new arrivals, best-seller tabs, EID20 banner, lookbook, testimonials), `Shop` (search/filter/sort/paginate — all working), `ProductDetail` (size/colour buttons, stock info, size-guide modal, reviews, related), `Cart` (qty/remove/coupon/totals), `Checkout` (validated PK-phone/address form, COD + mock online, confirmation with order number), `Login` (demo accounts, one-click fill), `Account` (order tracking + cancel, wishlist, profile edit, real local password change), `Admin` (dashboard cards + Recharts revenue chart + best sellers + low/out-of-stock, orders with status transitions, products/stock table, customers) — admin is staff-only, customers are redirected.

## Verified in this phase
- Backend `npm install` OK; `GET /api/health` → 200 JSON. `GET /api/products` without SQL Server → safe 500 JSON (no crash, no stack leak) — expected until SQL Server is set up.
- Frontend `npm run build` OK; `vite preview` serves the app.
- Pricing util unit-checked (see above).

## What is NOT yet built (Phases 2–6)
- **Phase 2 (in progress):** cart/order/coupon/customer/wishlist/admin route handlers + DB queries; checkout transaction with UPDLOCK stock deduction; coupon validation endpoint.
- **Phase 3:** frontend wired to the real API (Axios + `VITE_API_URL`); registration page; reviews submit; address management.
- **Phase 4:** admin product/category/coupon CRUD with image upload (Cloudinary optional), staff management, customer detail, settings editing, dashboard wired to `GET /api/admin/dashboard`.
- **Phase 5:** inventory adjustments + movement history UI, returns/refunds, invoice printing, finance reports + CSV export, mock payment verification.
- **Phase 6:** end-to-end testing of the 11 workflows in the brief, security review, performance pass.
- No SQL Server instance was available in this environment, so `schema.sql`/`seed.sql` are written but **not yet executed against a live server** — that is the first step on the client's machine (SSMS, free Express edition; instructions in README).

## Known limitations / decisions
- Product photos are Unsplash URLs in Phase 1; real uploads go through the admin form (Phase 4).
- No fake buttons: every button in the UI performs its action (local state in Phase 1). API-backed buttons that are not yet implemented return an honest message instead of pretending success.
- Registration UI is not in Phase 1 (the API endpoint already exists; the form lands in Phase 3). The Login page says so plainly instead of linking to a dead page.
- Chunk-size warning on build (633 kB JS, mostly Recharts) — code-splitting the admin bundle is a Phase 6 optimisation.
- No paid accounts, keys or packages were created anywhere.

## Next step (Phase 2)
1. Set up SQL Server Express + run `schema.sql` then `seed.sql`.
2. Implement cart, checkout (transaction), coupon validation, wishlist, customers and admin dashboard handlers.
3. Wire the frontend to the API and re-test the 11 workflows end to end.
