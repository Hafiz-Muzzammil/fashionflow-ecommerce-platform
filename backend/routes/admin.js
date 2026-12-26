// Admin routes — dashboard stats, sales reports, CSV export, settings.
// CRITICAL: every number is computed from the database with SQL aggregates.
// No hardcoded figures anywhere. Definitions used consistently:
//   revenue (dashboard)  = Delivered orders only (money actually earned)
//   sales (today/month)  = non-cancelled, non-returned orders
//   refunds              = Returned orders (and Cancelled orders that were Paid)
const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const { body } = require('express-validator');
const { query, getClient } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { authorizeStaff, authorizeRoles } = require('../middleware/roles');
const { handleValidation } = require('../utils/validators');

const router = express.Router();
router.use(authenticateToken, authorizeStaff);

// ---- Image uploads -------------------------------------------------------
// Two modes, same response shape ({ success, data: { url, filename } }):
//  - Cloudinary configured (CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY /
//    CLOUDINARY_API_SECRET in .env): file is held in memory and streamed
//    to Cloudinary; url is the returned secure_url. This is the mode for
//    hosted deploys, where the local disk is ephemeral.
//  - Otherwise (local dev): files land in backend/uploads/images and are
//    served as /images/<file> by server.js.
// Only image files, max 5 MB each.
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'images');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function cloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

const imageFileFilter = (req, file, cb) => {
  if (/^image\/(jpeg|png|webp|gif|avif)$/.test(file.mimetype)) cb(null, true);
  else cb(Object.assign(new Error('Only image files (JPEG, PNG, WebP, GIF, AVIF) are allowed.'), { status: 400 }));
};
const uploadLimits = { fileSize: 5 * 1024 * 1024 };

const uploadDisk = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '') || '.jpg';
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  fileFilter: imageFileFilter,
  limits: uploadLimits,
});
const uploadMemory = multer({
  storage: multer.memoryStorage(),
  fileFilter: imageFileFilter,
  limits: uploadLimits,
});

function uploadSingleImage(req, res, next) {
  const upload = cloudinaryConfigured() ? uploadMemory : uploadDisk;
  upload.single('image')(req, res, next);
}

let cloudinaryClient = null;
function getCloudinary() {
  if (!cloudinaryClient) {
    // Required lazily so local-only installs never load it.
    cloudinaryClient = require('cloudinary').v2;
    cloudinaryClient.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
  }
  return cloudinaryClient;
}

// POST /api/admin/upload — single image, returns its URL.
router.post('/upload', uploadSingleImage, async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'No image file received.' });
    if (!cloudinaryConfigured()) {
      return res.status(201).json({ success: true, data: { url: `/images/${req.file.filename}`, filename: req.file.filename } });
    }
    const result = await new Promise((resolve, reject) => {
      const stream = getCloudinary().uploader.upload_stream(
        { folder: 'fashionflow', resource_type: 'image' },
        (err, uploaded) => (err ? reject(err) : resolve(uploaded))
      );
      stream.end(req.file.buffer);
    });
    const filename = result.format ? `${result.public_id}.${result.format}` : result.public_id;
    return res.status(201).json({ success: true, data: { url: result.secure_url, filename } });
  } catch (err) { return next(err); }
});

// GET /api/admin/staff — Super Admin only. Staff users (every role except
// Customer) with their role and Staff-row details, if any.
router.get('/staff', authorizeRoles('Super Admin'), async (req, res, next) => {
  try {
    const result = await query(
      `SELECT u."UserId", u."FullName", u."Email", u."Phone", u."IsActive", u."CreatedAt",
              r."RoleName", s."EmployeeCode", s."Department", s."JoiningDate"
       FROM "Users" u JOIN "Roles" r ON r."RoleId" = u."RoleId"
       LEFT JOIN "Staff" s ON s."UserId" = u."UserId"
       WHERE r."RoleName" <> 'Customer' ORDER BY u."CreatedAt" DESC`
    );
    res.json({ success: true, data: result.rows });
  } catch (err) { next(err); }
});

// PATCH /api/admin/staff/:id/password — Super Admin only. Sets a staff
// member's real password at delivery (owner chooses it in the Admin UI;
// it is bcrypt-hashed here and never returned or logged).
router.patch('/staff/:id/password', authorizeRoles('Super Admin'),
  body('newPassword').isLength({ min: 8 }).withMessage('New password must be at least 8 characters.'),
  handleValidation, async (req, res, next) => {
    try {
      const id = parseInt(req.params.id, 10);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(404).json({ success: false, message: 'Staff account not found.' });
      }
      const existing = await query(
        `SELECT u."UserId", r."RoleName" FROM "Users" u
         JOIN "Roles" r ON r."RoleId" = u."RoleId" WHERE u."UserId" = $1`,
        [id]
      );
      const target = existing.rows[0];
      if (!target || target.RoleName === 'Customer') {
        return res.status(404).json({ success: false, message: 'Staff account not found.' });
      }
      const hash = await bcrypt.hash(req.body.newPassword, 10);
      await query(
        'UPDATE "Users" SET "PasswordHash" = $2 WHERE "UserId" = $1',
        [id, hash]
      );
      res.json({ success: true, message: 'Staff password updated. Share it with that staff member only.' });
    } catch (err) { next(err); }
  });

// GET /api/admin/products — staff only. ALL products (published AND
// unpublished) with variant counts and total stock, for the admin product
// table. The public GET /api/products only ever returns published rows.
router.get('/products', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const totalRes = await query('SELECT COUNT(*) AS "total" FROM "Products"');
    const total = Number(totalRes.rows[0].total);
    const list = await query(
      `SELECT p.*, c."Name" AS "CategoryName", c."Slug" AS "CategorySlug",
              (SELECT COUNT(*)::int FROM "ProductVariants" v WHERE v."ProductId" = p."ProductId" AND v."IsActive" = true) AS "VariantCount",
              (SELECT COALESCE(SUM("StockQty"), 0)::int FROM "ProductVariants" v WHERE v."ProductId" = p."ProductId" AND v."IsActive" = true) AS "TotalStock",
              (SELECT i."ImageUrl" FROM "ProductImages" i WHERE i."ProductId" = p."ProductId"
               ORDER BY i."DisplayOrder" LIMIT 1) AS "ImageUrl"
       FROM "Products" p JOIN "Categories" c ON c."CategoryId" = p."CategoryId"
       ORDER BY p."CreatedAt" DESC LIMIT $2 OFFSET $1`,
      [(page - 1) * limit, limit]
    );
    res.json({ success: true, data: list.rows, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) { next(err); }
});

// Non-cancelled/non-returned filter, plain and with the Orders alias "o".
const NON_CANCELLED = `"OrderStatus" NOT IN ('Cancelled', 'Returned')`;
const NON_CANCELLED_O = `o."OrderStatus" NOT IN ('Cancelled', 'Returned')`;

// GET /api/admin/dashboard
// "Today"/"this month"/day buckets are computed in UTC, matching the old
// UTC-clock-based definitions regardless of server timezone.
router.get('/dashboard', async (req, res, next) => {
  try {
    const [
      revenue, orders, customers, products, pending, completed,
      today, monthly, lowStock, revenueByDay, recentOrders, bestSellers,
    ] = await Promise.all([
      query(
        `SELECT COALESCE(SUM("TotalAmount"), 0) AS "value" FROM "Orders" WHERE "OrderStatus" = 'Delivered'`),
      query('SELECT COUNT(*) AS "value" FROM "Orders"'),
      query('SELECT COUNT(*) AS "value" FROM "Customers"'),
      query('SELECT COUNT(*) AS "value" FROM "Products" WHERE "IsPublished" = true'),
      query(`SELECT COUNT(*) AS "value" FROM "Orders" WHERE "OrderStatus" = 'Pending'`),
      query(`SELECT COUNT(*) AS "value" FROM "Orders" WHERE "OrderStatus" = 'Delivered'`),
      query(
        `SELECT COALESCE(SUM("TotalAmount"), 0) AS "value" FROM "Orders"
         WHERE ("CreatedAt" AT TIME ZONE 'UTC')::date = (NOW() AT TIME ZONE 'UTC')::date
         AND ${NON_CANCELLED}`),
      query(
        `SELECT COALESCE(SUM("TotalAmount"), 0) AS "value" FROM "Orders"
         WHERE EXTRACT(YEAR FROM "CreatedAt" AT TIME ZONE 'UTC') = EXTRACT(YEAR FROM NOW() AT TIME ZONE 'UTC')
         AND EXTRACT(MONTH FROM "CreatedAt" AT TIME ZONE 'UTC') = EXTRACT(MONTH FROM NOW() AT TIME ZONE 'UTC')
         AND ${NON_CANCELLED}`),
      query(
        `SELECT v."VariantId", v."SKU", v."Size", v."Colour", v."StockQty", p."ProductId", p."Name" AS "ProductName"
         FROM "ProductVariants" v JOIN "Products" p ON p."ProductId" = v."ProductId"
         WHERE v."IsActive" = true AND v."StockQty" < 5 ORDER BY v."StockQty" ASC
         LIMIT 10`),
      query(
        `SELECT ("CreatedAt" AT TIME ZONE 'UTC')::date AS "Day", COUNT(*) AS "Orders",
                COALESCE(SUM("TotalAmount"), 0) AS "Revenue"
         FROM "Orders" WHERE "CreatedAt" >= NOW() - INTERVAL '30 days' AND ${NON_CANCELLED}
         GROUP BY ("CreatedAt" AT TIME ZONE 'UTC')::date ORDER BY "Day"`),
      query(
        `SELECT o."OrderId", o."OrderNumber", o."TotalAmount", o."OrderStatus", o."PaymentStatus",
                o."CreatedAt", c."FullName" AS "CustomerName"
         FROM "Orders" o JOIN "Customers" c ON c."CustomerId" = o."CustomerId"
         ORDER BY o."CreatedAt" DESC LIMIT 10`),
      query(
        `SELECT p."ProductId", p."Name", SUM(oi."Quantity") AS "UnitsSold",
                COALESCE(SUM(oi."LineTotal"), 0) AS "Revenue"
         FROM "OrderItems" oi JOIN "Orders" o ON o."OrderId" = oi."OrderId"
         JOIN "Products" p ON p."ProductId" = oi."ProductId"
         WHERE ${NON_CANCELLED_O}
         GROUP BY p."ProductId", p."Name" ORDER BY "UnitsSold" DESC LIMIT 5`),
    ]);
    const lowStockRows = lowStock.rows;
    res.json({
      success: true,
      data: {
        totalRevenue: Number(revenue.rows[0].value),
        totalOrders: Number(orders.rows[0].value),
        totalCustomers: Number(customers.rows[0].value),
        totalProducts: Number(products.rows[0].value),
        pendingOrders: Number(pending.rows[0].value),
        completedOrders: Number(completed.rows[0].value),
        lowStockCount: lowStockRows.length,
        lowStock: lowStockRows,
        todaySales: Number(today.rows[0].value),
        monthlySales: Number(monthly.rows[0].value),
        revenueByDay: revenueByDay.rows.map((r) => ({
          day: r.Day instanceof Date ? r.Day.toISOString().slice(0, 10) : String(r.Day).slice(0, 10),
          orders: Number(r.Orders),
          revenue: Number(r.Revenue),
        })),
        recentOrders: recentOrders.rows,
        bestSellers: bestSellers.rows.map((r) => ({
          ...r,
          unitsSold: Number(r.UnitsSold),
          revenue: Number(r.Revenue),
        })),
      },
    });
  } catch (err) { next(err); }
});

// ---- Sales reports -------------------------------------------------------
// Shared filter parsing + grouping. group is a fixed server-side map — the
// query param only selects a key, it never reaches the SQL string.
// Period buckets are UTC, as before.
const GROUPINGS = {
  daily: {
    periodExpr: `TO_CHAR("CreatedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
    groupBy: `TO_CHAR("CreatedAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
  },
  weekly: {
    periodExpr: `EXTRACT(YEAR FROM "CreatedAt" AT TIME ZONE 'UTC')::int || '-W' || LPAD(EXTRACT(WEEK FROM "CreatedAt" AT TIME ZONE 'UTC')::int::text, 2, '0')`,
    groupBy: `EXTRACT(YEAR FROM "CreatedAt" AT TIME ZONE 'UTC'), EXTRACT(WEEK FROM "CreatedAt" AT TIME ZONE 'UTC')`,
  },
  monthly: {
    periodExpr: `TO_CHAR("CreatedAt" AT TIME ZONE 'UTC', 'YYYY-MM')`,
    groupBy: `TO_CHAR("CreatedAt" AT TIME ZONE 'UTC', 'YYYY-MM')`,
  },
};

function parseReportParams(req) {
  const group = GROUPINGS[req.query.group] ? req.query.group : 'daily';
  const to = req.query.to ? new Date(req.query.to) : new Date();
  const from = req.query.from
    ? new Date(req.query.from)
    : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
    const err = new Error('Invalid date range. Use ?from=YYYY-MM-DD&to=YYYY-MM-DD.');
    err.status = 400;
    throw err;
  }
  // Include the whole `to` day.
  to.setHours(23, 59, 59, 999);
  return { group, from, to };
}

async function salesSummary(from, to) {
  const result = await query(
    `SELECT COUNT(*) AS "Orders",
            COALESCE(SUM(CASE WHEN ${NON_CANCELLED} THEN "TotalAmount" ELSE 0 END), 0) AS "GrossRevenue",
            COALESCE(SUM(CASE WHEN ${NON_CANCELLED} THEN "DiscountAmount" ELSE 0 END), 0) AS "Discounts",
            COALESCE(SUM(CASE WHEN ${NON_CANCELLED} THEN "DeliveryCharge" ELSE 0 END), 0) AS "DeliveryCharges",
            COALESCE(SUM(CASE WHEN "OrderStatus" = 'Returned' THEN "TotalAmount" ELSE 0 END), 0) AS "Refunds",
            COALESCE(SUM(CASE WHEN "OrderStatus" = 'Delivered' THEN "TotalAmount" ELSE 0 END), 0) AS "DeliveredRevenue"
     FROM "Orders" WHERE "CreatedAt" >= $1 AND "CreatedAt" <= $2`,
    [from, to]
  );
  const row = result.rows[0];
  // Estimated gross profit: only order lines with a known cost price count.
  // If any delivered-order line has no cost, profit is incomplete, not zero.
  const profit = await query(
    `SELECT COALESCE(SUM((oi."UnitPrice" - oi."CostPrice") * oi."Quantity"), 0) AS "Profit",
            SUM(CASE WHEN oi."CostPrice" IS NULL THEN 1 ELSE 0 END) AS "UnknownCostLines"
     FROM "OrderItems" oi JOIN "Orders" o ON o."OrderId" = oi."OrderId"
     WHERE o."OrderStatus" = 'Delivered' AND o."CreatedAt" >= $1 AND o."CreatedAt" <= $2`,
    [from, to]
  );
  const breakdown = await query(
    `SELECT "PaymentMethod", COUNT(*) AS "Orders", COALESCE(SUM("TotalAmount"), 0) AS "Revenue"
     FROM "Orders" WHERE "CreatedAt" >= $1 AND "CreatedAt" <= $2 AND ${NON_CANCELLED}
     GROUP BY "PaymentMethod" ORDER BY "Revenue" DESC`,
    [from, to]
  );
  const topProducts = await query(
    `SELECT p."ProductId", p."Name", SUM(oi."Quantity") AS "UnitsSold",
            COALESCE(SUM(oi."LineTotal"), 0) AS "Revenue"
     FROM "OrderItems" oi JOIN "Orders" o ON o."OrderId" = oi."OrderId"
     JOIN "Products" p ON p."ProductId" = oi."ProductId"
     WHERE o."CreatedAt" >= $1 AND o."CreatedAt" <= $2 AND ${NON_CANCELLED_O}
     GROUP BY p."ProductId", p."Name" ORDER BY "UnitsSold" DESC LIMIT 5`,
    [from, to]
  );
  return {
    orders: Number(row.Orders),
    grossRevenue: Number(row.GrossRevenue),
    discounts: Number(row.Discounts),
    deliveryCharges: Number(row.DeliveryCharges),
    refunds: Number(row.Refunds),
    deliveredRevenue: Number(row.DeliveredRevenue),
    estimatedGrossProfit: Number(profit.rows[0].Profit), // known-cost lines only
    profitIncomplete: Number(profit.rows[0].UnknownCostLines) > 0,
    paymentMethodBreakdown: breakdown.rows.map((r) => ({
      paymentMethod: r.PaymentMethod, orders: Number(r.Orders), revenue: Number(r.Revenue),
    })),
    topProducts: topProducts.rows.map((r) => ({
      ...r, unitsSold: Number(r.UnitsSold), revenue: Number(r.Revenue),
    })),
  };
}

// GET /api/admin/reports/sales?from&to&group=daily|weekly|monthly
router.get('/reports/sales', authorizeRoles('Store Manager'), async (req, res, next) => {
  try {
    const { group, from, to } = parseReportParams(req);
    const { periodExpr, groupBy } = GROUPINGS[group];
    const rows = await query(
      `SELECT ${periodExpr} AS "Period", COUNT(*) AS "Orders",
              COALESCE(SUM(CASE WHEN ${NON_CANCELLED} THEN "TotalAmount" ELSE 0 END), 0) AS "GrossRevenue",
              COALESCE(SUM(CASE WHEN ${NON_CANCELLED} THEN "DiscountAmount" ELSE 0 END), 0) AS "Discounts",
              COALESCE(SUM(CASE WHEN ${NON_CANCELLED} THEN "DeliveryCharge" ELSE 0 END), 0) AS "DeliveryCharges",
              COALESCE(SUM(CASE WHEN "OrderStatus" = 'Returned' THEN "TotalAmount" ELSE 0 END), 0) AS "Refunds"
       FROM "Orders" WHERE "CreatedAt" >= $1 AND "CreatedAt" <= $2
       GROUP BY ${groupBy} ORDER BY "Period"`,
      [from, to]
    );
    const summary = await salesSummary(from, to);
    res.json({
      success: true,
      data: {
        group,
        from: from.toISOString().slice(0, 10),
        to: to.toISOString().slice(0, 10),
        summary,
        rows: rows.rows.map((r) => ({
          period: r.Period,
          orders: Number(r.Orders),
          grossRevenue: Number(r.GrossRevenue),
          discounts: Number(r.Discounts),
          deliveryCharges: Number(r.DeliveryCharges),
          refunds: Number(r.Refunds),
        })),
      },
    });
  } catch (err) { next(err); }
});

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

// GET /api/admin/reports/export.csv?from&to — per-order CSV export.
router.get('/reports/export.csv', authorizeRoles('Store Manager'), async (req, res, next) => {
  try {
    const { from, to } = parseReportParams(req);
    const result = await query(
      `SELECT o."OrderNumber", o."CreatedAt", c."FullName" AS "CustomerName", c."Email" AS "CustomerEmail",
              o."OrderStatus", o."PaymentMethod", o."PaymentStatus", o."Subtotal", o."DiscountAmount",
              o."DeliveryCharge", o."TaxAmount", o."TotalAmount", o."CouponCode"
       FROM "Orders" o JOIN "Customers" c ON c."CustomerId" = o."CustomerId"
       WHERE o."CreatedAt" >= $1 AND o."CreatedAt" <= $2 ORDER BY o."CreatedAt" DESC`,
      [from, to]
    );
    const header = ['OrderNumber', 'Date', 'Customer', 'Email', 'OrderStatus', 'PaymentMethod', 'PaymentStatus',
      'Subtotal', 'Discount', 'DeliveryCharge', 'Tax', 'Total', 'CouponCode'];
    const lines = [header.join(',')];
    for (const r of result.rows) {
      lines.push([
        r.OrderNumber,
        r.CreatedAt instanceof Date ? r.CreatedAt.toISOString().slice(0, 10) : r.CreatedAt,
        r.CustomerName, r.CustomerEmail, r.OrderStatus, r.PaymentMethod, r.PaymentStatus,
        r.Subtotal, r.DiscountAmount, r.DeliveryCharge, r.TaxAmount, r.TotalAmount, r.CouponCode || '',
      ].map(csvEscape).join(','));
    }
    const filename = `fashionflow-orders-${from.toISOString().slice(0, 10)}-to-${to.toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(lines.join('\n'));
  } catch (err) { next(err); }
});

// ---- Inventory (variant-level stock) -------------------------------------
// All three endpoints are staff-only for Store Manager / Inventory Manager
// (Super Admin bypasses via authorizeRoles). Every stock change runs in
// one transaction: variant row locked, new stock computed from the DB,
// Inventory mirror + ledger row written, product cached stock refreshed.
// A removal that would take stock below zero is rejected (400).
const INVENTORY_ROLES = ['Super Admin', 'Store Manager', 'Inventory Manager'];
const TX_TYPES = ['StockIn', 'StockOut', 'Adjustment', 'Sale', 'Return', 'Damage'];

// GET /api/admin/inventory — every active variant with product, SKU, stock.
router.get('/inventory', authorizeRoles(...INVENTORY_ROLES), async (req, res, next) => {
  try {
    const result = await query(
      `SELECT v."VariantId", v."ProductId", v."SKU", v."Size", v."Colour", v."ColourHex", v."Price",
              v."StockQty", COALESCE(i."LowStockThreshold", 5) AS "LowStockThreshold",
              p."Name" AS "ProductName", p."Slug" AS "ProductSlug"
       FROM "ProductVariants" v JOIN "Products" p ON p."ProductId" = v."ProductId"
       LEFT JOIN "Inventory" i ON i."VariantId" = v."VariantId"
       WHERE v."IsActive" = true ORDER BY p."Name", v."Size", v."Colour"`
    );
    res.json({ success: true, data: result.rows });
  } catch (err) { next(err); }
});

// GET /api/admin/inventory/low-stock?threshold=5
router.get('/inventory/low-stock', authorizeRoles(...INVENTORY_ROLES), async (req, res, next) => {
  try {
    const threshold = Math.min(100, Math.max(1, parseInt(req.query.threshold, 10) || 5));
    const result = await query(
      `SELECT v."VariantId", v."SKU", v."Size", v."Colour", v."StockQty", p."Name" AS "ProductName"
       FROM "ProductVariants" v JOIN "Products" p ON p."ProductId" = v."ProductId"
       WHERE v."IsActive" = true AND v."StockQty" < $1 ORDER BY v."StockQty" ASC`,
      [threshold]
    );
    res.json({ success: true, data: result.rows, threshold });
  } catch (err) { next(err); }
});

// GET /api/admin/inventory/transactions?variantId=&type=&page=&limit=
router.get('/inventory/transactions', authorizeRoles(...INVENTORY_ROLES), async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const variantId = parseInt(req.query.variantId, 10);
    const type = TX_TYPES.includes(req.query.type) ? req.query.type : null;
    const where = [];
    const params = [];
    if (Number.isInteger(variantId) && variantId > 0) {
      params.push(variantId);
      where.push(`t."VariantId" = $${params.length}`);
    }
    if (type) {
      params.push(type);
      where.push(`t."TransactionType" = $${params.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const totalRes = await query(
      `SELECT COUNT(*) AS "total" FROM "InventoryTransactions" t ${whereSql}`,
      params
    );
    const total = Number(totalRes.rows[0].total);
    const list = await query(
      `SELECT t.*, v."SKU", v."Size", v."Colour", p."Name" AS "ProductName",
              u."FullName" AS "CreatedByName"
       FROM "InventoryTransactions" t
       JOIN "ProductVariants" v ON v."VariantId" = t."VariantId"
       JOIN "Products" p ON p."ProductId" = v."ProductId"
       LEFT JOIN "Users" u ON u."UserId" = t."CreatedBy"
       ${whereSql} ORDER BY t."CreatedAt" DESC, t."TransactionId" DESC
       LIMIT $${params.length + 2} OFFSET $${params.length + 1}`,
      [...params, (page - 1) * limit, limit]
    );
    res.json({ success: true, data: list.rows, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) { next(err); }
});

// POST /api/admin/inventory/adjust — { variantId, quantityChange, reason?, transactionType? }
router.post(
  '/inventory/adjust',
  authorizeRoles(...INVENTORY_ROLES),
  [
    body('variantId').isInt({ min: 1 }).withMessage('A valid variant is required.'),
    body('quantityChange').isInt().withMessage('Quantity change must be a whole number.')
      .custom((v) => Number(v) !== 0).withMessage('Quantity change cannot be zero.'),
    body('transactionType').optional().isIn(['StockIn', 'StockOut', 'Adjustment'])
      .withMessage('Type must be StockIn, StockOut or Adjustment.'),
    body('reason').optional().trim().isLength({ max: 255 }).withMessage('Reason is too long (max 255 characters).'),
  ],
  handleValidation,
  async (req, res, next) => {
    const client = await getClient().catch((err) => { next(err); return null; });
    if (!client) return;
    try {
      const change = Number(req.body.quantityChange);
      const type = req.body.transactionType
        || (change > 0 ? 'StockIn' : 'StockOut');
      await client.query('BEGIN');
      const locked = await client.query(
        `SELECT "VariantId", "ProductId", "SKU", "StockQty" FROM "ProductVariants"
         WHERE "VariantId" = $1 AND "IsActive" = true FOR UPDATE`,
        [req.body.variantId]
      );
      if (!locked.rows.length) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Variant not found.' });
      }
      const row = locked.rows[0];
      const newStock = Number(row.StockQty) + change;
      if (newStock < 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: `Cannot remove ${Math.abs(change)} unit(s): only ${row.StockQty} in stock for ${row.SKU}.`,
        });
      }
      await client.query(
        'UPDATE "ProductVariants" SET "StockQty" = $2 WHERE "VariantId" = $1',
        [row.VariantId, newStock]
      );
      // Inventory mirror upsert (update, else insert — no unique-index
      // assumption; the variant row lock above serializes adjusters).
      const mirror = await client.query(
        'UPDATE "Inventory" SET "QuantityOnHand" = $2, "LastUpdated" = NOW() WHERE "VariantId" = $1',
        [row.VariantId, newStock]
      );
      if (mirror.rowCount === 0) {
        await client.query(
          'INSERT INTO "Inventory" ("VariantId", "QuantityOnHand") VALUES ($1, $2)',
          [row.VariantId, newStock]
        );
      }
      const txRes = await client.query(
        `INSERT INTO "InventoryTransactions"
         ("VariantId", "TransactionType", "QuantityChange", "QuantityAfter", "Reason", "ReferenceType", "ReferenceId", "CreatedBy")
         VALUES ($1, $2, $3, $4, $5, 'Adjustment', NULL, $6)
         RETURNING "TransactionId"`,
        [
          row.VariantId,
          type,
          change,
          newStock,
          req.body.reason || (change > 0 ? 'Manual stock-in' : 'Manual stock-out'),
          req.user.userId,
        ]
      );
      await client.query(
        `UPDATE "Products" SET "StockQty" = (SELECT COALESCE(SUM("StockQty"), 0)
         FROM "ProductVariants" WHERE "ProductId" = $1) WHERE "ProductId" = $1`,
        [row.ProductId]
      );
      await client.query('COMMIT');
      res.json({
        success: true,
        message: `Stock updated for ${row.SKU}: ${row.StockQty} → ${newStock}.`,
        data: { variantId: row.VariantId, sku: row.SKU, stockQty: newStock, transactionId: txRes.rows[0].TransactionId },
      });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      next(err);
    } finally {
      client.release();
    }
  }
);

// GET /api/admin/newsletter — subscriber list (staff only).
router.get('/newsletter', authorizeStaff, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const totalRes = await query('SELECT COUNT(*) AS "total" FROM "NewsletterSubscribers"');
    const total = Number(totalRes.rows[0].total);
    const list = await query(
      `SELECT "SubscriberId", "Email", "IsActive", "SubscribedAt" FROM "NewsletterSubscribers"
       ORDER BY "SubscribedAt" DESC LIMIT $2 OFFSET $1`,
      [(page - 1) * limit, limit]
    );
    res.json({ success: true, data: list.rows, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) { next(err); }
});

// ---- Store settings ------------------------------------------------------
// GET /api/admin/settings — all settings as { key: value }.
router.get('/settings', async (req, res, next) => {
  try {
    const result = await query('SELECT "SettingKey", "SettingValue" FROM "StoreSettings"');
    const settings = {};
    for (const row of result.rows) settings[row.SettingKey] = row.SettingValue;
    res.json({ success: true, data: settings });
  } catch (err) { next(err); }
});

const SETTING_KEYS = new Set([
  'store_name', 'store_email', 'store_phone', 'store_address', 'currency',
  'currency_symbol', 'delivery_charge', 'free_delivery_threshold', 'tax_rate',
  'cod_enabled', 'online_payment_enabled', 'return_days', 'facebook_url', 'instagram_url',
  'return_policy', 'shipping_policy', 'privacy_policy',
]);
const NUMERIC_SETTINGS = new Set(['delivery_charge', 'free_delivery_threshold', 'tax_rate', 'return_days']);

// PUT /api/admin/settings — upsert allowlisted keys only.
router.put(
  '/settings',
  authorizeRoles('Super Admin', 'Store Manager'),
  [body().custom((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Settings must be an object.');
    for (const key of Object.keys(value)) {
      if (!SETTING_KEYS.has(key)) throw new Error(`Unknown setting: ${key}.`);
      if (NUMERIC_SETTINGS.has(key) && Number.isNaN(Number(value[key]))) {
        throw new Error(`${key} must be a number.`);
      }
    }
    return true;
  })],
  handleValidation,
  async (req, res, next) => {
    try {
      for (const [key, value] of Object.entries(req.body)) {
        // Upsert without assuming a unique index on SettingKey.
        const updated = await query(
          'UPDATE "StoreSettings" SET "SettingValue" = $2, "UpdatedAt" = NOW() WHERE "SettingKey" = $1',
          [key, String(value)]
        );
        if (updated.rowCount === 0) {
          await query(
            'INSERT INTO "StoreSettings" ("SettingKey", "SettingValue") VALUES ($1, $2)',
            [key, String(value)]
          );
        }
      }
      const result = await query('SELECT "SettingKey", "SettingValue" FROM "StoreSettings"');
      const settings = {};
      for (const row of result.rows) settings[row.SettingKey] = row.SettingValue;
      res.json({ success: true, message: 'Settings saved.', data: settings });
    } catch (err) { next(err); }
  }
);

module.exports = router;
