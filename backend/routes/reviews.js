// Review routes — added in Phase 3 (no review endpoint existed before).
// POST /api/reviews — a logged-in customer reviews a product they bought.
// The purchase check is server-side: a Delivered order for this customer
// containing the product must exist (or the given orderId must be such an
// order). Reviews are stored unapproved and only appear publicly
// after an admin approves them, so no fake review can be injected.
// GET /api/reviews/product/:productId — public, approved reviews only.
const express = require('express');
const { body } = require('express-validator');
const { pool, query } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { handleValidation } = require('../utils/validators');
const { resolveCustomerId } = require('../utils/helpers');
const { notifyAdmins } = require('../utils/notifications');

const router = express.Router();

// GET /api/reviews/product/:productId — approved reviews with reviewer name.
router.get('/product/:productId', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT r."ReviewId", r."Rating", r."Title", r."Comment", r."CreatedAt",
              c."FullName" AS "CustomerName"
       FROM "Reviews" r JOIN "Customers" c ON c."CustomerId" = r."CustomerId"
       WHERE r."ProductId" = $1 AND r."IsApproved" = true
       ORDER BY r."CreatedAt" DESC`,
      [req.params.productId]
    );
    res.json({ success: true, data: result.rows });
  } catch (err) { next(err); }
});

// POST /api/reviews — customer only, purchased + delivered only.
router.post(
  '/',
  authenticateToken,
  [
    body('productId').isInt({ min: 1 }).withMessage('A valid product is required.'),
    body('orderId').optional().isInt({ min: 1 }).withMessage('Order must be a valid order.'),
    body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5.'),
    body('title').optional().trim().isLength({ max: 200 }),
    body('comment').optional().trim().isLength({ max: 1000 }),
  ],
  handleValidation,
  async (req, res, next) => {
    try {
      const { productId, orderId, rating, title, comment } = req.body;
      const customerId = await resolveCustomerId(pool, req.user);
      if (!customerId) {
        return res.status(403).json({ success: false, message: 'A customer account is required to leave a review.' });
      }
      const product = await query(
        'SELECT "ProductId", "Name" FROM "Products" WHERE "ProductId" = $1 AND "IsPublished" = true',
        [productId]
      );
      if (!product.rows.length) {
        return res.status(404).json({ success: false, message: 'Product not found.' });
      }
      // Purchase proof: a Delivered order of this customer with this product.
      let purchase;
      if (orderId) {
        purchase = await query(
          `SELECT o."OrderId" FROM "Orders" o JOIN "OrderItems" oi ON oi."OrderId" = o."OrderId"
           WHERE o."OrderId" = $2 AND o."CustomerId" = $1
           AND o."OrderStatus" = 'Delivered' AND oi."ProductId" = $3`,
          [customerId, orderId, productId]
        );
      } else {
        purchase = await query(
          `SELECT o."OrderId" FROM "Orders" o JOIN "OrderItems" oi ON oi."OrderId" = o."OrderId"
           WHERE o."CustomerId" = $1 AND o."OrderStatus" = 'Delivered'
           AND oi."ProductId" = $2 ORDER BY o."CreatedAt" DESC LIMIT 1`,
          [customerId, productId]
        );
      }
      if (!purchase.rows.length) {
        return res.status(403).json({
          success: false,
          message: 'You can only review products from an order that has been delivered.',
        });
      }
      const created = await query(
        `INSERT INTO "Reviews" ("ProductId", "CustomerId", "OrderId", "Rating", "Title", "Comment")
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING "ReviewId"`,
        [
          productId,
          customerId,
          purchase.rows[0].OrderId,
          rating,
          title ? String(title).trim() : null,
          comment ? String(comment).trim() : null,
        ]
      );
      // Best-effort admin notification: the review stays invisible until
      // an admin approves it, so staff need to know it is waiting.
      await notifyAdmins({
        title: 'New review waiting for approval',
        message: `A ${rating}-star review for ${product.rows[0].Name} was submitted and is pending approval.`,
        type: 'Review',
        referenceId: created.rows[0].ReviewId,
        customerId,
      });
      res.status(201).json({
        success: true,
        message: 'Review submitted — it will appear after approval.',
        data: { reviewId: created.rows[0].ReviewId },
      });
    } catch (err) { next(err); }
  }
);

module.exports = router;
