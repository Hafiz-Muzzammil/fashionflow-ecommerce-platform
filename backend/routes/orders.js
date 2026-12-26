// Order routes — checkout, tracking, admin processing.
// CHECKOUT SAFETY (enforced here, see docs/ARCHITECTURE.md):
//  1. The client sends only variantIds + quantities + couponCode + address/
//     shipping info. Any price/total sent by the client is ignored.
//  2. ONE transaction locks variant rows (SELECT ... FOR UPDATE), re-reads
//     prices/stock from the DB, validates the coupon, and computes totals
//     with utils/pricing. Stock is decremented atomically inside the
//     transaction.
//  3. Inserts Orders + OrderItems (price snapshots) + Payments +
//     OrderStatusHistory + InventoryTransactions, and clears the ordered
//     lines from the customer's cart.
//  4. Idempotency: a client-supplied X-Idempotency-Key header is stored on
//     Orders (migration 002). Replaying the same key returns the original
//     order instead of deducting stock again.
// Status machine: Pending -> Confirmed -> Processing -> Shipped -> Delivered;
// Cancelled (from Pending/Confirmed/Processing); Returned (from Delivered).
// Every transition writes OrderStatusHistory. Cancelling/returning restores
// variant stock exactly once via the inventory ledger.
const express = require('express');
const { body } = require('express-validator');
const { pool, query, getClient } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { authorizeRoles, authorizeStaff } = require('../middleware/roles');
const { handleValidation } = require('../utils/validators');
const { calculateOrderTotals, generateOrderNumber } = require('../utils/pricing');
const {
  resolveCustomerId,
  getStoreSettings,
  getCouponByCode,
  assertCouponUsable,
  getOrderDetail,
  restoreStock,
} = require('../utils/helpers');
const { notifyAdmins } = require('../utils/notifications');

const router = express.Router();
router.use(authenticateToken);

const TRANSITIONS = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Processing', 'Cancelled'],
  Processing: ['Shipped', 'Cancelled'],
  Shipped: ['Delivered'],
  Delivered: ['Returned'],
  Cancelled: [],
  Returned: [],
};
const ALL_STATUSES = Object.keys(TRANSITIONS);

function fail(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  throw err;
}

// Applies a validated status change inside a transaction (single client):
// updates the order, writes history, restores stock on Cancelled/Returned,
// marks COD payment Paid on delivery, and adjusts the customer's cached
// totals. The caller must have validated the transition against
// TRANSITIONS first.
async function applyStatusChange(client, order, newStatus, userId, notes) {
  const oldStatus = order.OrderStatus;
  await client.query(
    'UPDATE "Orders" SET "OrderStatus" = $2, "UpdatedAt" = NOW() WHERE "OrderId" = $1',
    [order.OrderId, newStatus]
  );
  await client.query(
    `INSERT INTO "OrderStatusHistory" ("OrderId", "OldStatus", "NewStatus", "ChangedBy", "Notes")
     VALUES ($1, $2, $3, $4, $5)`,
    [order.OrderId, oldStatus, newStatus, userId || null, notes || null]
  );
  if (newStatus === 'Cancelled' || newStatus === 'Returned') {
    await restoreStock(client, order.OrderId, userId);
    // Customer totals: a cancelled order never counted; a returned order
    // no longer counts as spending (order count itself stays as history).
    if (newStatus === 'Cancelled') {
      await client.query(
        `UPDATE "Customers" SET "TotalOrders" = CASE WHEN "TotalOrders" > 0 THEN "TotalOrders" - 1 ELSE 0 END,
         "TotalSpent" = CASE WHEN "TotalSpent" >= $2 THEN "TotalSpent" - $2 ELSE 0 END
         WHERE "CustomerId" = $1`,
        [order.CustomerId, order.TotalAmount]
      );
    } else {
      await client.query(
        `UPDATE "Customers" SET "TotalSpent" = CASE WHEN "TotalSpent" >= $2 THEN "TotalSpent" - $2 ELSE 0 END
         WHERE "CustomerId" = $1`,
        [order.CustomerId, order.TotalAmount]
      );
    }
    // A paid order that is cancelled/returned is refunded: the Payments
    // row becomes Refunded and the order's PaymentStatus follows it, so
    // the refund amount/status are visible in order detail and invoices.
    // The refund amount is the order total (full refund).
    await client.query(
      `UPDATE "Payments" SET "Status" = 'Refunded' WHERE "OrderId" = $1 AND "Status" = 'Paid'`,
      [order.OrderId]
    );
    await client.query(
      `UPDATE "Orders" SET "PaymentStatus" = 'Refunded' WHERE "OrderId" = $1
       AND EXISTS (SELECT 1 FROM "Payments" WHERE "OrderId" = $1 AND "Status" = 'Refunded')`,
      [order.OrderId]
    );
  }
  if (newStatus === 'Delivered' && order.PaymentMethod === 'COD') {
    // Cash is collected on delivery.
    await client.query(
      `UPDATE "Payments" SET "Status" = 'Paid', "PaidAt" = NOW()
       WHERE "OrderId" = $1 AND "Status" = 'Pending'`,
      [order.OrderId]
    );
    await client.query(
      `UPDATE "Orders" SET "PaymentStatus" = 'Paid' WHERE "OrderId" = $1
       AND EXISTS (SELECT 1 FROM "Payments" WHERE "OrderId" = $1 AND "Status" = 'Paid')`,
      [order.OrderId]
    );
  }
}

async function loadOrderOr404(orderId) {
  const result = await query(
    'SELECT * FROM "Orders" WHERE "OrderId" = $1',
    [orderId]
  );
  return result.rows.length ? result.rows[0] : null;
}

// Runs applyStatusChange in its own transaction on a single client.
async function runStatusChange(order, newStatus, userId, notes) {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    await applyStatusChange(client, order, newStatus, userId, notes);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const checkoutValidation = [
  body('items').optional().isArray().withMessage('Items must be a list.'),
  body('items.*.variantId').isInt({ min: 1 }).withMessage('Each item needs a valid variant.'),
  body('items.*.quantity').isInt({ min: 1, max: 10 }).withMessage('Quantity must be between 1 and 10.'),
  body('paymentMethod').isIn(['COD', 'Online', 'BankTransfer']).withMessage('Payment method must be COD, Online or BankTransfer.'),
  body('shippingName').trim().isLength({ min: 3 }).withMessage('Recipient name is required.'),
  body('shippingPhone').trim().isLength({ min: 10 }).withMessage('A valid phone number is required.'),
  body('shippingAddress').trim().isLength({ min: 5 }).withMessage('Shipping address is required.'),
  body('shippingCity').trim().isLength({ min: 2 }).withMessage('City is required.'),
  body('shippingPostalCode').optional().trim(),
  body('couponCode').optional().trim(),
  body('addressId').optional().isInt({ min: 1 }),
  body('notes').optional().trim().isLength({ max: 500 }),
];

// POST /api/orders — checkout. Body: items? (defaults to the cart),
// paymentMethod, shippingName/Phone/Address/City[/PostalCode], couponCode?,
// addressId?, notes?. Prices/totals in the body are ignored.
router.post('/', checkoutValidation, handleValidation, async (req, res, next) => {
  const idempotencyKey = req.headers['x-idempotency-key']
    ? String(req.headers['x-idempotency-key']).slice(0, 100)
    : null;
  try {
    const customerId = await resolveCustomerId(pool, req.user);
    if (!customerId) {
      return res.status(403).json({ success: false, message: 'A customer account is required to place an order.' });
    }

    // Idempotency replay, checked before the cart is even looked at: the
    // first checkout cleared the cart, so a cart-based retry would
    // otherwise fail with "cart is empty" instead of returning the
    // original order. (The in-transaction check below still guards the
    // concurrent-retry race.)
    if (idempotencyKey) {
      const existing = await query(
        'SELECT "OrderId" FROM "Orders" WHERE "IdempotencyKey" = $1 AND "CustomerId" = $2',
        [idempotencyKey, customerId]
      );
      if (existing.rows.length) {
        const detail = await getOrderDetail(pool, existing.rows[0].OrderId);
        return res.json({ success: true, message: 'Order already placed.', data: detail, duplicate: true });
      }
    }

    // Items: explicit list, or fall back to the customer's cart.
    let requested = Array.isArray(req.body.items) ? req.body.items : [];
    if (!requested.length) {
      const cart = await query(
        `SELECT ci."VariantId", ci."Quantity" FROM "CartItems" ci
         JOIN "Carts" c ON c."CartId" = ci."CartId" WHERE c."CustomerId" = $1`,
        [customerId]
      );
      requested = cart.rows.map((r) => ({ variantId: r.VariantId, quantity: r.Quantity }));
    }
    if (!requested.length) {
      return res.status(400).json({ success: false, message: 'Your cart is empty. Add items before checkout.' });
    }
    // Merge duplicate variant lines (same variant twice in one request).
    const merged = new Map();
    for (const it of requested) {
      merged.set(it.variantId, (merged.get(it.variantId) || 0) + Number(it.quantity));
    }
    const items = [...merged.entries()].map(([variantId, quantity]) => ({ variantId, quantity }));

    let orderId;
    let orderNumber;
    let totals;
    let duplicateDetail = null;
    let isDuplicate = false;
    const client = await getClient();
    try {
      await client.query('BEGIN');
      // Idempotency replay: same key + same customer returns the original.
      if (idempotencyKey) {
        const existing = await client.query(
          'SELECT "OrderId" FROM "Orders" WHERE "IdempotencyKey" = $1 AND "CustomerId" = $2',
          [idempotencyKey, customerId]
        );
        if (existing.rows.length) {
          isDuplicate = true;
          duplicateDetail = await getOrderDetail(client, existing.rows[0].OrderId);
          await client.query('COMMIT');
        }
      }

      if (!isDuplicate) {
        // Address must belong to this customer when one is given.
        if (req.body.addressId) {
          const addr = await client.query(
            'SELECT "AddressId" FROM "Addresses" WHERE "AddressId" = $1 AND "CustomerId" = $2',
            [req.body.addressId, customerId]
          );
          if (!addr.rows.length) fail('The selected address does not belong to this account.', 400);
        }

        // Lock + re-read every variant from the DB (price + stock are the
        // database's, never the client's).
        const lines = [];
        for (const it of items) {
          const v = await client.query(
            `SELECT v.*, p."Name" AS "ProductName", p."IsPublished"
             FROM "ProductVariants" v
             JOIN "Products" p ON p."ProductId" = v."ProductId"
             WHERE v."VariantId" = $1 FOR UPDATE OF v`,
            [it.variantId]
          );
          if (!v.rows.length || !v.rows[0].IsActive || !v.rows[0].IsPublished) {
            fail('One of the selected products is no longer available.', 409);
          }
          const row = v.rows[0];
          if (Number(row.StockQty) < it.quantity) {
            fail(`Only ${row.StockQty} unit(s) left for ${row.ProductName} (${row.Size}, ${row.Colour}).`, 409);
          }
          lines.push({
            variantId: row.VariantId,
            productId: row.ProductId,
            productName: row.ProductName,
            size: row.Size,
            colour: row.Colour,
            sku: row.SKU,
            unitPrice: Number(row.Price),
            costPrice: row.CostPrice === null ? null : Number(row.CostPrice),
            quantity: it.quantity,
          });
        }

        // Coupon (validated against the real subtotal) + store settings.
        const subtotalPreview = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
        let coupon = null;
        if (req.body.couponCode) {
          coupon = await getCouponByCode(client, req.body.couponCode);
          assertCouponUsable(coupon, subtotalPreview);
        }
        const settings = await getStoreSettings(client);
        totals = calculateOrderTotals({ items: lines, coupon, settings });

        // Unique order number (retry on the astronomically unlikely collision).
        orderNumber = generateOrderNumber();
        for (let attempt = 0; attempt < 3; attempt++) {
          const clash = await client.query(
            'SELECT "OrderId" FROM "Orders" WHERE "OrderNumber" = $1',
            [orderNumber]
          );
          if (!clash.rows.length) break;
          orderNumber = generateOrderNumber();
        }

        const orderRes = await client.query(
          `INSERT INTO "Orders" ("OrderNumber", "CustomerId", "AddressId", "ShippingName", "ShippingPhone",
           "ShippingAddress", "ShippingCity", "ShippingPostalCode", "Subtotal", "DiscountAmount",
           "DeliveryCharge", "TaxAmount", "TotalAmount", "CouponId", "CouponCode", "PaymentMethod",
           "PaymentStatus", "OrderStatus", "Notes", "IdempotencyKey")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
           'Pending', 'Pending', $17, $18)
           RETURNING "OrderId"`,
          [
            orderNumber,
            customerId,
            req.body.addressId || null,
            req.body.shippingName,
            req.body.shippingPhone,
            req.body.shippingAddress,
            req.body.shippingCity,
            req.body.shippingPostalCode || null,
            totals.subtotal,
            totals.discountAmount,
            totals.deliveryCharge,
            totals.taxAmount,
            totals.totalAmount,
            coupon ? coupon.CouponId : null,
            coupon ? coupon.Code : null,
            req.body.paymentMethod,
            req.body.notes || null,
            idempotencyKey,
          ]
        );
        orderId = orderRes.rows[0].OrderId;

        // Snapshot items + atomic stock deduction + inventory ledger.
        for (const line of lines) {
          await client.query(
            `INSERT INTO "OrderItems" ("OrderId", "VariantId", "ProductId", "ProductName", "Size", "Colour",
             "SKU", "UnitPrice", "CostPrice", "Quantity", "LineTotal")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              orderId,
              line.variantId,
              line.productId,
              line.productName,
              line.size,
              line.colour,
              line.sku,
              line.unitPrice,
              line.costPrice,
              line.quantity,
              Math.round(line.unitPrice * line.quantity * 100) / 100,
            ]
          );
          // Decrement only if enough stock remains (second guard inside the tx).
          const deducted = await client.query(
            `UPDATE "ProductVariants" SET "StockQty" = "StockQty" - $2
             WHERE "VariantId" = $1 AND "StockQty" >= $2
             RETURNING "StockQty"`,
            [line.variantId, line.quantity]
          );
          if (!deducted.rows.length) fail(`Stock ran out for ${line.productName} (${line.size}, ${line.colour}).`, 409);
          const newStock = Number(deducted.rows[0].StockQty);
          await client.query(
            'UPDATE "Inventory" SET "QuantityOnHand" = $2, "LastUpdated" = NOW() WHERE "VariantId" = $1',
            [line.variantId, newStock]
          );
          await client.query(
            `INSERT INTO "InventoryTransactions" ("VariantId", "TransactionType", "QuantityChange",
             "QuantityAfter", "Reason", "ReferenceType", "ReferenceId", "CreatedBy")
             VALUES ($1, 'Sale', $2, $3, 'Order placed', 'Order', $4, $5)`,
            [line.variantId, -line.quantity, newStock, orderId, req.user.userId]
          );
          await client.query(
            `UPDATE "Products" SET "StockQty" = (SELECT COALESCE(SUM("StockQty"), 0)
             FROM "ProductVariants" WHERE "ProductId" = $1) WHERE "ProductId" = $1`,
            [line.productId]
          );
        }

        if (coupon) {
          await client.query(
            'UPDATE "Coupons" SET "UsageCount" = "UsageCount" + 1 WHERE "CouponId" = $1',
            [coupon.CouponId]
          );
        }

        // Payment row: COD stays Pending until delivery; the mock online
        // gateway is a sandbox simulation (PAYMENT_MODE=mock) — no real money.
        const isMockOnline = req.body.paymentMethod === 'Online';
        await client.query(
          `INSERT INTO "Payments" ("OrderId", "PaymentMethod", "Amount", "TransactionRef", "Status", "PaidAt")
           VALUES ($1, $2, $3, $4, $5, ${isMockOnline ? 'NOW()' : 'NULL'})`,
          [
            orderId,
            req.body.paymentMethod,
            totals.totalAmount,
            isMockOnline ? `MOCK-${orderNumber}` : null,
            isMockOnline ? 'Paid' : 'Pending',
          ]
        );

        await client.query(
          `INSERT INTO "OrderStatusHistory" ("OrderId", "OldStatus", "NewStatus", "ChangedBy")
           VALUES ($1, NULL, 'Pending', NULL)`,
          [orderId]
        );

        await client.query(
          `UPDATE "Customers" SET "TotalOrders" = "TotalOrders" + 1, "TotalSpent" = "TotalSpent" + $2
           WHERE "CustomerId" = $1`,
          [customerId, totals.totalAmount]
        );

        // Remove the ordered lines from the customer's cart (if they were there).
        const cartRes = await client.query(
          'SELECT "CartId" FROM "Carts" WHERE "CustomerId" = $1',
          [customerId]
        );
        if (cartRes.rows.length) {
          const cartId = cartRes.rows[0].CartId;
          for (const line of lines) {
            await client.query(
              'DELETE FROM "CartItems" WHERE "CartId" = $1 AND "VariantId" = $2',
              [cartId, line.variantId]
            );
          }
        }

        await client.query('COMMIT');
      }
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }

    if (isDuplicate) {
      return res.json({ success: true, message: 'Order already placed.', data: duplicateDetail, duplicate: true });
    }
    // Notify owner/managers (best-effort, after commit — a notification
    // failure can never undo or block the order). Idempotent replays
    // return above, so a retried checkout does not notify twice.
    await notifyAdmins({
      title: `New order ${orderNumber}`,
      message: `${req.body.shippingName} placed an order of Rs ${Number(totals.totalAmount).toLocaleString('en-US')} (${req.body.paymentMethod}). It is waiting to be confirmed.`,
      type: 'Order',
      referenceId: orderId,
      customerId,
    });
    const detail = await getOrderDetail(pool, orderId);
    return res.status(201).json({ success: true, message: 'Order placed successfully.', data: detail });
  } catch (err) { next(err); }
});

// GET /api/orders/mine — the logged-in customer's orders (paginated).
router.get('/mine', async (req, res, next) => {
  try {
    const customerId = await resolveCustomerId(pool, req.user);
    if (!customerId) return res.json({ success: true, data: [], total: 0, page: 1, totalPages: 0 });
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const totalRes = await query(
      'SELECT COUNT(*) AS "total" FROM "Orders" WHERE "CustomerId" = $1',
      [customerId]
    );
    const total = Number(totalRes.rows[0].total);
    const list = await query(
      `SELECT o.*, (SELECT COUNT(*)::int FROM "OrderItems" oi WHERE oi."OrderId" = o."OrderId") AS "ItemCount"
       FROM "Orders" o WHERE o."CustomerId" = $1 ORDER BY o."CreatedAt" DESC
       LIMIT $3 OFFSET $2`,
      [customerId, (page - 1) * limit, limit]
    );
    res.json({ success: true, data: list.rows, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) { next(err); }
});

// GET /api/orders/:id — owner (customer) or any staff member.
router.get('/:id', async (req, res, next) => {
  try {
    const order = await loadOrderOr404(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    const customerId = await resolveCustomerId(pool, req.user);
    const isStaff = req.user.role !== 'Customer';
    if (!isStaff && order.CustomerId !== customerId) {
      return res.status(403).json({ success: false, message: 'This order belongs to another customer.' });
    }
    res.json({ success: true, data: await getOrderDetail(pool, order.OrderId) });
  } catch (err) { next(err); }
});

// GET /api/orders — staff list. ?status=&search= (order no. or numeric id)
// &paymentStatus=&page=&limit=. Search matches OrderNumber (ILIKE) or OrderId.
router.get('/', authorizeStaff, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const { status, search, paymentStatus } = req.query;
    const where = [];
    const params = [];
    const addParam = (value) => {
      params.push(value);
      return `$${params.length}`;
    };
    if (status && ALL_STATUSES.includes(status)) where.push(`o."OrderStatus" = ${addParam(status)}`);
    if (paymentStatus) where.push(`o."PaymentStatus" = ${addParam(paymentStatus)}`);
    if (search) {
      const likePh = addParam(`%${search}%`);
      where.push(/^\d+$/.test(String(search))
        ? `(o."OrderId" = ${addParam(parseInt(search, 10))} OR o."OrderNumber" ILIKE ${likePh})`
        : `o."OrderNumber" ILIKE ${likePh}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const totalRes = await query(
      `SELECT COUNT(*) AS "total" FROM "Orders" o ${whereSql}`,
      params
    );
    const total = Number(totalRes.rows[0].total);
    const list = await query(
      `SELECT o.*, c."FullName" AS "CustomerName", c."Email" AS "CustomerEmail",
              (SELECT COUNT(*)::int FROM "OrderItems" oi WHERE oi."OrderId" = o."OrderId") AS "ItemCount"
       FROM "Orders" o JOIN "Customers" c ON c."CustomerId" = o."CustomerId" ${whereSql}
       ORDER BY o."CreatedAt" DESC LIMIT $${params.length + 2} OFFSET $${params.length + 1}`,
      [...params, (page - 1) * limit, limit]
    );
    res.json({ success: true, data: list.rows, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) { next(err); }
});

// Shared status-change handler used by PUT and PATCH /:id/status (staff).
async function handleStatusChange(req, res, next) {
  try {
    const { status, notes } = req.body;
    if (!status || !ALL_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: `Status must be one of: ${ALL_STATUSES.join(', ')}.` });
    }
    const order = await loadOrderOr404(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (!TRANSITIONS[order.OrderStatus].includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot change an order from ${order.OrderStatus} to ${status}.`,
      });
    }
    await runStatusChange(order, status, req.user.userId, notes);
    // Cancellations and returns are money/stock events the owner should
    // see even when another staff member processed them.
    if (status === 'Cancelled' || status === 'Returned') {
      await notifyAdmins({
        title: status === 'Cancelled' ? `Order ${order.OrderNumber} cancelled` : `Return processed for ${order.OrderNumber}`,
        message: `Order ${order.OrderNumber} (Rs ${Number(order.TotalAmount).toLocaleString('en-US')}) was ${status.toLowerCase()} by staff. Stock has been restored.`,
        type: 'Order',
        referenceId: order.OrderId,
        customerId: order.CustomerId,
      });
    }
    res.json({ success: true, message: `Order ${status.toLowerCase()}.`, data: await getOrderDetail(pool, order.OrderId) });
  } catch (err) { next(err); }
}

// PUT + PATCH /api/orders/:id/status — staff (Order Manager / Store Manager).
router.put('/:id/status', authorizeRoles('Order Manager', 'Store Manager'), handleStatusChange);
router.patch('/:id/status', authorizeRoles('Order Manager', 'Store Manager'), handleStatusChange);

// PUT + POST /api/orders/:id/cancel — owner (Pending/Confirmed only) or staff.
// Restores stock in a transaction and writes history.
async function handleCancel(req, res, next) {
  try {
    const order = await loadOrderOr404(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    const customerId = await resolveCustomerId(pool, req.user);
    const isStaff = req.user.role !== 'Customer';
    if (!isStaff && order.CustomerId !== customerId) {
      return res.status(403).json({ success: false, message: 'This order belongs to another customer.' });
    }
    if (!['Pending', 'Confirmed'].includes(order.OrderStatus)) {
      return res.status(400).json({
        success: false,
        message: `Only Pending or Confirmed orders can be cancelled (this one is ${order.OrderStatus}).`,
      });
    }
    await runStatusChange(order, 'Cancelled', req.user.userId, req.body.notes || 'Cancelled');
    await notifyAdmins({
      title: `Order ${order.OrderNumber} cancelled`,
      message: `Order ${order.OrderNumber} (Rs ${Number(order.TotalAmount).toLocaleString('en-US')}) was cancelled ${isStaff ? 'by staff' : 'by the customer'}. Stock has been restored.`,
      type: 'Order',
      referenceId: order.OrderId,
      customerId: order.CustomerId,
    });
    res.json({ success: true, message: 'Order cancelled and stock restored.', data: await getOrderDetail(pool, order.OrderId) });
  } catch (err) { next(err); }
}
router.put('/:id/cancel', handleCancel);
router.post('/:id/cancel', handleCancel);

// POST /api/orders/:id/return — staff only, from Delivered. Restores stock.
router.post('/:id/return', authorizeRoles('Order Manager', 'Store Manager'), async (req, res, next) => {
  try {
    const order = await loadOrderOr404(req.params.id);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found.' });
    if (order.OrderStatus !== 'Delivered') {
      return res.status(400).json({
        success: false,
        message: `Only Delivered orders can be returned (this one is ${order.OrderStatus}).`,
      });
    }
    await runStatusChange(order, 'Returned', req.user.userId, req.body.notes || 'Returned');
    await notifyAdmins({
      title: `Return processed for ${order.OrderNumber}`,
      message: `Order ${order.OrderNumber} (Rs ${Number(order.TotalAmount).toLocaleString('en-US')}) was returned. Stock has been restored and any paid amount marked refunded.`,
      type: 'Order',
      referenceId: order.OrderId,
      customerId: order.CustomerId,
    });
    res.json({ success: true, message: 'Order returned and stock restored.', data: await getOrderDetail(pool, order.OrderId) });
  } catch (err) { next(err); }
});

module.exports = router;
