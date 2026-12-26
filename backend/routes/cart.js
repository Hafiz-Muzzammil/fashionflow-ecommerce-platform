// Cart routes — customer only (JWT). Cart is keyed by variant, so the same
// product in two sizes is two lines. Stock is validated on add/update; the
// authoritative stock check happens again at checkout (row-locking
// transaction). Cart persists per logged-in customer (Carts/CartItems
// tables). Guest carts are intentionally NOT merged — Phase 1 decision,
// see docs/ARCHITECTURE.md.
const express = require('express');
const { body } = require('express-validator');
const { pool, query } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { handleValidation, cartItemValidation } = require('../utils/validators');
const { resolveCustomerId } = require('../utils/helpers');

const router = express.Router();
router.use(authenticateToken);

// Load (or create, on write paths) the customer's cart with joined lines.
async function loadCart(customerId) {
  const cartRes = await query(
    'SELECT "CartId" FROM "Carts" WHERE "CustomerId" = $1',
    [customerId]
  );
  if (!cartRes.rows.length) return { cartId: null, items: [], subtotal: 0, itemCount: 0 };
  const cartId = cartRes.rows[0].CartId;
  const items = await query(
    `SELECT ci."CartItemId", ci."VariantId", ci."Quantity",
            v."ProductId", v."Size", v."Colour", v."ColourHex", v."SKU", v."Price", v."StockQty",
            p."Name" AS "ProductName", p."Slug" AS "ProductSlug", p."IsPublished",
            (SELECT i."ImageUrl" FROM "ProductImages" i WHERE i."ProductId" = v."ProductId"
             ORDER BY i."DisplayOrder" LIMIT 1) AS "ImageUrl"
     FROM "CartItems" ci
     JOIN "ProductVariants" v ON v."VariantId" = ci."VariantId"
     JOIN "Products" p ON p."ProductId" = v."ProductId"
     WHERE ci."CartId" = $1 ORDER BY ci."AddedAt"`,
    [cartId]
  );
  const lines = items.rows.map((it) => ({
    ...it,
    lineTotal: Math.round(Number(it.Price) * Number(it.Quantity) * 100) / 100,
  }));
  return {
    cartId,
    items: lines,
    subtotal: Math.round(lines.reduce((s, it) => s + it.lineTotal, 0) * 100) / 100,
    itemCount: lines.reduce((s, it) => s + Number(it.Quantity), 0),
  };
}

async function getOrCreateCartId(customerId) {
  const existing = await query(
    'SELECT "CartId" FROM "Carts" WHERE "CustomerId" = $1',
    [customerId]
  );
  if (existing.rows.length) return existing.rows[0].CartId;
  const created = await query(
    'INSERT INTO "Carts" ("CustomerId") VALUES ($1) RETURNING "CartId"',
    [customerId]
  );
  return created.rows[0].CartId;
}

async function requireCustomer(req, res) {
  const customerId = await resolveCustomerId(pool, req.user);
  if (!customerId) {
    res.status(403).json({ success: false, message: 'A customer account is required for the cart.' });
    return null;
  }
  return customerId;
}

// GET /api/cart — current customer's cart (empty cart object when none yet).
router.get('/', async (req, res, next) => {
  try {
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    res.json({ success: true, data: await loadCart(customerId) });
  } catch (err) { next(err); }
});

// POST /api/cart/items — add a variant (merges with an existing line).
router.post('/items', cartItemValidation, handleValidation, async (req, res, next) => {
  try {
    const { variantId, quantity } = req.body;
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;

    const variant = await query(
      `SELECT v.*, p."IsPublished" FROM "ProductVariants" v
       JOIN "Products" p ON p."ProductId" = v."ProductId" WHERE v."VariantId" = $1`,
      [variantId]
    );
    if (!variant.rows.length || !variant.rows[0].IsActive || !variant.rows[0].IsPublished) {
      return res.status(404).json({ success: false, message: 'This product variant is not available.' });
    }
    const stock = Number(variant.rows[0].StockQty);
    if (stock <= 0) {
      return res.status(409).json({ success: false, message: 'This size/colour is out of stock.' });
    }

    const cartId = await getOrCreateCartId(customerId);
    const existing = await query(
      'SELECT "CartItemId", "Quantity" FROM "CartItems" WHERE "CartId" = $1 AND "VariantId" = $2',
      [cartId, variantId]
    );
    const newQty = (existing.rows.length ? Number(existing.rows[0].Quantity) : 0) + Number(quantity);
    if (newQty > stock) {
      return res.status(409).json({ success: false, message: `Only ${stock} unit(s) available for this size/colour.` });
    }
    if (existing.rows.length) {
      await query(
        'UPDATE "CartItems" SET "Quantity" = $2 WHERE "CartItemId" = $1',
        [existing.rows[0].CartItemId, newQty]
      );
    } else {
      await query(
        'INSERT INTO "CartItems" ("CartId", "VariantId", "Quantity") VALUES ($1, $2, $3)',
        [cartId, variantId, quantity]
      );
    }
    res.status(201).json({ success: true, message: 'Added to cart.', data: await loadCart(customerId) });
  } catch (err) { next(err); }
});

// PUT /api/cart/items/:id — set a line's quantity (stock-checked).
router.put(
  '/items/:id',
  [body('quantity').isInt({ min: 1, max: 10 }).withMessage('Quantity must be between 1 and 10.')],
  handleValidation,
  async (req, res, next) => {
    try {
      const customerId = await requireCustomer(req, res);
      if (!customerId) return;
      const line = await query(
        `SELECT ci."CartItemId", ci."VariantId", v."StockQty" FROM "CartItems" ci
         JOIN "Carts" c ON c."CartId" = ci."CartId"
         JOIN "ProductVariants" v ON v."VariantId" = ci."VariantId"
         WHERE ci."CartItemId" = $1 AND c."CustomerId" = $2`,
        [req.params.id, customerId]
      );
      if (!line.rows.length) {
        return res.status(404).json({ success: false, message: 'Cart item not found.' });
      }
      if (Number(req.body.quantity) > Number(line.rows[0].StockQty)) {
        return res.status(409).json({ success: false, message: `Only ${line.rows[0].StockQty} unit(s) available for this size/colour.` });
      }
      await query(
        'UPDATE "CartItems" SET "Quantity" = $2 WHERE "CartItemId" = $1',
        [req.params.id, req.body.quantity]
      );
      res.json({ success: true, message: 'Quantity updated.', data: await loadCart(customerId) });
    } catch (err) { next(err); }
  }
);

// DELETE /api/cart/items/:id — remove one line.
router.delete('/items/:id', async (req, res, next) => {
  try {
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    const deleted = await query(
      `DELETE FROM "CartItems" ci USING "Carts" c
       WHERE c."CartId" = ci."CartId" AND ci."CartItemId" = $1 AND c."CustomerId" = $2`,
      [req.params.id, customerId]
    );
    if (deleted.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Cart item not found.' });
    }
    res.json({ success: true, message: 'Item removed from cart.', data: await loadCart(customerId) });
  } catch (err) { next(err); }
});

// DELETE /api/cart — clear the whole cart.
router.delete('/', async (req, res, next) => {
  try {
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    await query(
      `DELETE FROM "CartItems" ci USING "Carts" c
       WHERE c."CartId" = ci."CartId" AND c."CustomerId" = $1`,
      [customerId]
    );
    res.json({ success: true, message: 'Cart cleared.', data: await loadCart(customerId) });
  } catch (err) { next(err); }
});

module.exports = router;
