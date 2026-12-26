// Wishlist — customer only. POST toggles (add/remove) so the product page
// needs a single call; DELETE removes explicitly. One row per customer +
// product (UQ_Wishlist_Customer_Product in the schema).
const express = require('express');
const { pool, query } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { resolveCustomerId } = require('../utils/helpers');

const router = express.Router();
router.use(authenticateToken);

async function requireCustomer(req, res) {
  const customerId = await resolveCustomerId(pool, req.user);
  if (!customerId) {
    res.status(403).json({ success: false, message: 'A customer account is required for the wishlist.' });
    return null;
  }
  return customerId;
}

async function loadWishlist(customerId) {
  const result = await query(
    `SELECT w."WishlistId", w."ProductId", w."AddedAt", p."Name", p."Slug", p."BasePrice",
            p."OriginalPrice", p."IsPublished",
            (SELECT i."ImageUrl" FROM "ProductImages" i WHERE i."ProductId" = w."ProductId"
             ORDER BY i."DisplayOrder" LIMIT 1) AS "ImageUrl"
     FROM "Wishlists" w JOIN "Products" p ON p."ProductId" = w."ProductId"
     WHERE w."CustomerId" = $1 ORDER BY w."AddedAt" DESC`,
    [customerId]
  );
  return result.rows;
}

// GET /api/wishlist
router.get('/', async (req, res, next) => {
  try {
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    res.json({ success: true, data: await loadWishlist(customerId) });
  } catch (err) { next(err); }
});

// POST /api/wishlist — toggle. Body: { productId }.
// Returns { wishlisted: true|false } plus the updated list.
router.post('/', async (req, res, next) => {
  try {
    const { productId } = req.body;
    if (!productId || !Number.isInteger(Number(productId))) {
      return res.status(400).json({ success: false, message: 'A valid product is required.' });
    }
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    const product = await query(
      'SELECT "ProductId" FROM "Products" WHERE "ProductId" = $1 AND "IsPublished" = true',
      [productId]
    );
    if (!product.rows.length) {
      return res.status(404).json({ success: false, message: 'Product not found.' });
    }
    const existing = await query(
      'SELECT "WishlistId" FROM "Wishlists" WHERE "CustomerId" = $1 AND "ProductId" = $2',
      [customerId, productId]
    );
    let wishlisted;
    if (existing.rows.length) {
      await query('DELETE FROM "Wishlists" WHERE "WishlistId" = $1', [existing.rows[0].WishlistId]);
      wishlisted = false;
    } else {
      await query(
        'INSERT INTO "Wishlists" ("CustomerId", "ProductId") VALUES ($1, $2)',
        [customerId, productId]
      );
      wishlisted = true;
    }
    res.json({ success: true, wishlisted, data: await loadWishlist(customerId) });
  } catch (err) { next(err); }
});

// DELETE /api/wishlist/:productId — remove explicitly.
router.delete('/:productId', async (req, res, next) => {
  try {
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    const deleted = await query(
      'DELETE FROM "Wishlists" WHERE "CustomerId" = $1 AND "ProductId" = $2',
      [customerId, req.params.productId]
    );
    if (deleted.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Product is not in your wishlist.' });
    }
    res.json({ success: true, message: 'Removed from wishlist.', data: await loadWishlist(customerId) });
  } catch (err) { next(err); }
});

module.exports = router;
