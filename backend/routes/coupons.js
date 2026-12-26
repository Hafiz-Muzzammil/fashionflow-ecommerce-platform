// Coupon routes — customer validation + admin CRUD.
// Validation rules: exists (case-insensitive), active, inside the date
// window, under the usage limit, and the (cart) subtotal meets the minimum
// order. Discount math is server-side only (utils/pricing).
const express = require('express');
const { body } = require('express-validator');
const { pool, query } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/roles');
const { handleValidation, couponValidation } = require('../utils/validators');
const { calculateOrderTotals } = require('../utils/pricing');
const { getCouponByCode, assertCouponUsable, resolveCustomerId } = require('../utils/helpers');

const router = express.Router();
const adminOnly = [authenticateToken, authorizeRoles('Store Manager')];

// POST /api/coupons/validate — logged-in customer.
// Body: { code, subtotal? }. When subtotal is omitted it is computed from
// the customer's cart (DB prices, never client prices).
router.post('/validate', authenticateToken, async (req, res, next) => {
  try {
    const { code } = req.body;
    if (!code || !String(code).trim()) {
      return res.status(400).json({ success: false, message: 'Coupon code is required.' });
    }
    let subtotal = Number(req.body.subtotal);
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      const customerId = await resolveCustomerId(pool, req.user);
      if (!customerId) {
        return res.status(400).json({ success: false, message: 'Add items to your cart first, or send a subtotal.' });
      }
      const cart = await query(
        `SELECT COALESCE(SUM(v."Price" * ci."Quantity"), 0) AS "Subtotal"
         FROM "CartItems" ci JOIN "Carts" c ON c."CartId" = ci."CartId"
         JOIN "ProductVariants" v ON v."VariantId" = ci."VariantId"
         WHERE c."CustomerId" = $1`,
        [customerId]
      );
      subtotal = Number(cart.rows[0].Subtotal);
    }
    if (subtotal <= 0) {
      return res.status(400).json({ success: false, message: 'Your cart is empty.' });
    }
    const coupon = await getCouponByCode(pool, code);
    assertCouponUsable(coupon, subtotal);
    // Discount only — delivery/tax are computed at checkout.
    const totals = calculateOrderTotals({
      items: [{ unitPrice: subtotal, quantity: 1 }],
      coupon,
      settings: { delivery_charge: 0, free_delivery_threshold: 0, tax_rate: 0 },
    });
    res.json({
      success: true,
      data: {
        code: coupon.Code,
        discountType: coupon.DiscountType,
        discountValue: Number(coupon.DiscountValue),
        minimumOrderAmount: Number(coupon.MinimumOrderAmount),
        maxDiscountAmount: coupon.MaxDiscountAmount === null ? null : Number(coupon.MaxDiscountAmount),
        subtotal: Math.round(subtotal * 100) / 100,
        discountAmount: totals.discountAmount,
      },
    });
  } catch (err) { next(err); }
});

// GET /api/coupons — admin list (paginated, newest first).
router.get('/', ...adminOnly, async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const totalRes = await query('SELECT COUNT(*) AS "total" FROM "Coupons"');
    const total = Number(totalRes.rows[0].total);
    const list = await query(
      `SELECT * FROM "Coupons" ORDER BY "CreatedAt" DESC LIMIT $2 OFFSET $1`,
      [(page - 1) * limit, limit]
    );
    res.json({ success: true, data: list.rows, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) { next(err); }
});

// POST /api/coupons — admin create.
router.post('/', ...adminOnly, couponValidation, handleValidation, async (req, res, next) => {
  try {
    const code = String(req.body.code).trim().toUpperCase();
    const clash = await query(
      'SELECT "CouponId" FROM "Coupons" WHERE UPPER("Code") = UPPER($1)',
      [code]
    );
    if (clash.rows.length) {
      return res.status(409).json({ success: false, message: 'A coupon with this code already exists.' });
    }
    if (req.body.discountType === 'Percentage' && Number(req.body.discountValue) > 100) {
      return res.status(400).json({ success: false, message: 'Percentage discount cannot exceed 100.' });
    }
    const created = await query(
      `INSERT INTO "Coupons" ("Code", "DiscountType", "DiscountValue", "MinimumOrderAmount",
       "MaxDiscountAmount", "UsageLimit", "ValidFrom", "ValidTo")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        code,
        req.body.discountType,
        req.body.discountValue,
        req.body.minimumOrderAmount ?? 0,
        req.body.maxDiscountAmount ?? null,
        req.body.usageLimit ?? null,
        req.body.validFrom ? new Date(req.body.validFrom) : new Date(),
        new Date(req.body.validTo),
      ]
    );
    res.status(201).json({ success: true, message: 'Coupon created.', data: created.rows[0] });
  } catch (err) { next(err); }
});

// PUT /api/coupons/:id — admin edit (incl. deactivate via isActive: false).
router.put(
  '/:id',
  ...adminOnly,
  [
    body('discountType').optional().isIn(['Percentage', 'FixedAmount']),
    body('discountValue').optional().isFloat({ gt: 0 }),
    body('minimumOrderAmount').optional().isFloat({ min: 0 }),
    body('maxDiscountAmount').optional({ nullable: true }).isFloat({ min: 0 }),
    body('usageLimit').optional({ nullable: true }).isInt({ min: 1 }),
    body('validTo').optional().isISO8601(),
    body('isActive').optional().isBoolean(),
  ],
  handleValidation,
  async (req, res, next) => {
    try {
      const existing = await query(
        'SELECT * FROM "Coupons" WHERE "CouponId" = $1',
        [req.params.id]
      );
      if (!existing.rows.length) {
        return res.status(404).json({ success: false, message: 'Coupon not found.' });
      }
      const row = existing.rows[0];
      const next = {
        discountType: req.body.discountType ?? row.DiscountType,
        discountValue: req.body.discountValue ?? row.DiscountValue,
        minimumOrderAmount: req.body.minimumOrderAmount ?? row.MinimumOrderAmount,
        maxDiscountAmount: req.body.maxDiscountAmount !== undefined ? req.body.maxDiscountAmount : row.MaxDiscountAmount,
        usageLimit: req.body.usageLimit !== undefined ? req.body.usageLimit : row.UsageLimit,
        validTo: req.body.validTo ? new Date(req.body.validTo) : row.ValidTo,
        isActive: req.body.isActive !== undefined ? req.body.isActive : row.IsActive,
      };
      if (next.discountType === 'Percentage' && Number(next.discountValue) > 100) {
        return res.status(400).json({ success: false, message: 'Percentage discount cannot exceed 100.' });
      }
      await query(
        `UPDATE "Coupons" SET "DiscountType" = $2, "DiscountValue" = $3,
         "MinimumOrderAmount" = $4, "MaxDiscountAmount" = $5,
         "UsageLimit" = $6, "ValidTo" = $7, "IsActive" = $8
         WHERE "CouponId" = $1`,
        [
          req.params.id,
          next.discountType,
          next.discountValue,
          next.minimumOrderAmount,
          next.maxDiscountAmount,
          next.usageLimit,
          next.validTo,
          next.isActive === true || next.isActive === 'true',
        ]
      );
      const updated = await query(
        'SELECT * FROM "Coupons" WHERE "CouponId" = $1',
        [req.params.id]
      );
      res.json({ success: true, message: 'Coupon updated.', data: updated.rows[0] });
    } catch (err) { next(err); }
  }
);

// DELETE /api/coupons/:id — admin deactivate (soft: orders keep their coupon
// reference, so the row is never hard-deleted).
router.delete('/:id', ...adminOnly, async (req, res, next) => {
  try {
    const result = await query(
      'UPDATE "Coupons" SET "IsActive" = false WHERE "CouponId" = $1',
      [req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Coupon not found.' });
    }
    res.json({ success: true, message: 'Coupon deactivated.' });
  } catch (err) { next(err); }
});

module.exports = router;
