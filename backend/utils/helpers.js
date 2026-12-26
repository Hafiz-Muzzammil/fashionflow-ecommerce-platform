// Shared DB helpers for Phase 2 routes.
// Every helper takes `db` = the pg pool OR a pooled client (inside a
// transaction) — both expose .query(text, params) — so the same helper
// works inside and outside transactions.
// All SQL here is parameterized; no user input is ever concatenated.
// Identifiers are quoted PascalCase exactly as in the Postgres schema.

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

// Resolve the Customers.CustomerId for the logged-in user.
// JWT payload carries customerId when present; staff logins have none, so
// fall back to a lookup by Users.UserId. Returns null when the user has no
// customer row (e.g. a staff account trying to shop).
async function resolveCustomerId(db, user) {
  if (user && user.customerId) return user.customerId;
  if (!user || !user.userId) return null;
  const result = await db.query(
    'SELECT "CustomerId" FROM "Customers" WHERE "UserId" = $1',
    [user.userId]
  );
  return result.rows.length ? result.rows[0].CustomerId : null;
}

// StoreSettings as a plain { key: value } object (all values are strings).
async function getStoreSettings(db) {
  const result = await db.query('SELECT "SettingKey", "SettingValue" FROM "StoreSettings"');
  const settings = {};
  for (const row of result.rows) settings[row.SettingKey] = row.SettingValue;
  return settings;
}

// Coupon lookup by code (case-insensitive). Returns the row or null.
async function getCouponByCode(db, code) {
  const result = await db.query(
    'SELECT * FROM "Coupons" WHERE UPPER("Code") = UPPER($1)',
    [String(code).trim()]
  );
  return result.rows.length ? result.rows[0] : null;
}

// Throws a 400/404 Error when a coupon cannot be used for this subtotal.
// Checks: exists, active, date window, usage limit, minimum order.
function assertCouponUsable(coupon, subtotal) {
  const fail = (message, status = 400) => {
    const err = new Error(message);
    err.status = status;
    throw err;
  };
  if (!coupon) fail('Coupon code not found.', 404);
  if (!coupon.IsActive) fail('This coupon is no longer active.');
  const now = new Date();
  if (coupon.ValidFrom && new Date(coupon.ValidFrom) > now) fail('This coupon is not active yet.');
  if (coupon.ValidTo && new Date(coupon.ValidTo) < now) fail('This coupon has expired.');
  if (coupon.UsageLimit !== null && coupon.UsageLimit !== undefined && Number(coupon.UsageCount) >= Number(coupon.UsageLimit)) {
    fail('This coupon has reached its usage limit.');
  }
  if (subtotal < Number(coupon.MinimumOrderAmount || 0)) {
    fail(`This coupon requires a minimum order of Rs ${coupon.MinimumOrderAmount}.`);
  }
  return coupon;
}

// Full order detail: order row + snapshot items + status history + payments.
// Used by checkout, order detail, and the idempotency replay path.
async function getOrderDetail(db, orderId) {
  const orderRes = await db.query(
    `SELECT o.*, c."FullName" AS "CustomerName", c."Email" AS "CustomerEmail"
     FROM "Orders" o JOIN "Customers" c ON c."CustomerId" = o."CustomerId"
     WHERE o."OrderId" = $1`,
    [orderId]
  );
  if (!orderRes.rows.length) return null;
  const order = orderRes.rows[0];
  const items = await db.query(
    `SELECT oi.*, p."Slug" AS "ProductSlug",
            (SELECT i."ImageUrl" FROM "ProductImages" i WHERE i."ProductId" = oi."ProductId"
             ORDER BY i."DisplayOrder" LIMIT 1) AS "ImageUrl"
     FROM "OrderItems" oi LEFT JOIN "Products" p ON p."ProductId" = oi."ProductId"
     WHERE oi."OrderId" = $1 ORDER BY oi."OrderItemId"`,
    [orderId]
  );
  const history = await db.query(
    `SELECT h.*, u."FullName" AS "ChangedByName" FROM "OrderStatusHistory" h
     LEFT JOIN "Users" u ON u."UserId" = h."ChangedBy"
     WHERE h."OrderId" = $1 ORDER BY h."ChangedAt", h."HistoryId"`,
    [orderId]
  );
  const payments = await db.query(
    'SELECT * FROM "Payments" WHERE "OrderId" = $1 ORDER BY "CreatedAt"',
    [orderId]
  );
  return { ...order, items: items.rows, history: history.rows, payments: payments.rows };
}

// Restore stock for every item of an order (cancel / return). Must be called
// INSIDE a transaction on a single client. Writes the Inventory ledger
// ('Return') and refreshes the cached Products.StockQty sum. Callers must
// ensure this runs only once per order — the status machine guarantees a
// single Cancelled/Returned transition, so a second call cannot happen
// through the API.
async function restoreStock(client, orderId, userId) {
  const items = await client.query(
    'SELECT "VariantId", "ProductId", "Quantity" FROM "OrderItems" WHERE "OrderId" = $1',
    [orderId]
  );
  for (const it of items.rows) {
    const locked = await client.query(
      'SELECT "StockQty" FROM "ProductVariants" WHERE "VariantId" = $1 FOR UPDATE',
      [it.VariantId]
    );
    if (!locked.rows.length) continue; // variant deleted — nothing to restore
    const newStock = Number(locked.rows[0].StockQty) + Number(it.Quantity);
    await client.query(
      'UPDATE "ProductVariants" SET "StockQty" = $2 WHERE "VariantId" = $1',
      [it.VariantId, newStock]
    );
    await client.query(
      'UPDATE "Inventory" SET "QuantityOnHand" = $2, "LastUpdated" = NOW() WHERE "VariantId" = $1',
      [it.VariantId, newStock]
    );
    await client.query(
      `INSERT INTO "InventoryTransactions"
       ("VariantId", "TransactionType", "QuantityChange", "QuantityAfter", "Reason", "ReferenceType", "ReferenceId", "CreatedBy")
       VALUES ($1, 'Return', $2, $3, 'Order cancelled/returned - stock restored', 'Order', $4, $5)`,
      [it.VariantId, it.Quantity, newStock, orderId, userId || null]
    );
    await client.query(
      `UPDATE "Products" SET "StockQty" = (SELECT COALESCE(SUM("StockQty"), 0)
       FROM "ProductVariants" WHERE "ProductId" = $1) WHERE "ProductId" = $1`,
      [it.ProductId]
    );
  }
}

module.exports = {
  slugify,
  resolveCustomerId,
  getStoreSettings,
  getCouponByCode,
  assertCouponUsable,
  getOrderDetail,
  restoreStock,
};
