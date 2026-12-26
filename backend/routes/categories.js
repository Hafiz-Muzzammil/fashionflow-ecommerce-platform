// Category routes — public list, admin create (POST). Update/delete
// endpoints do not exist yet: the Admin UI only creates categories, so
// no dead buttons were added for them (see docs/PHASE6-REPORT.md).
const express = require('express');
const { body } = require('express-validator');
const { query } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/roles');
const { handleValidation } = require('../utils/validators');
const { slugify } = require('../utils/helpers');

const router = express.Router();

// GET /api/categories — active categories with product counts.
router.get('/', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT c.*, (SELECT COUNT(*)::int FROM "Products" p
                     WHERE p."CategoryId" = c."CategoryId" AND p."IsPublished" = true) AS "ProductCount"
       FROM "Categories" c WHERE c."IsActive" = true ORDER BY c."DisplayOrder", c."Name"`
    );
    res.json({ success: true, data: result.rows });
  } catch (err) { next(err); }
});

// POST /api/categories — admin (Store Manager; Super Admin bypasses).
// Body: { name, slug?, description?, parentCategoryId?, imageUrl?, displayOrder? }
router.post(
  '/',
  authenticateToken,
  authorizeRoles('Store Manager'),
  [
    body('name').trim().isLength({ min: 2 }).withMessage('Category name is required.'),
    body('slug').optional().trim(),
    body('parentCategoryId').optional({ nullable: true }).isInt({ min: 1 }),
    body('displayOrder').optional().isInt({ min: 0 }),
  ],
  handleValidation,
  async (req, res, next) => {
    try {
      const slug = slugify(req.body.slug || req.body.name);
      if (!slug) {
        return res.status(400).json({ success: false, message: 'Category name must contain letters or numbers.' });
      }
      const clash = await query(
        'SELECT "CategoryId" FROM "Categories" WHERE "Slug" = $1',
        [slug]
      );
      if (clash.rows.length) {
        return res.status(409).json({ success: false, message: 'A category with this slug already exists.' });
      }
      if (req.body.parentCategoryId) {
        const parent = await query(
          'SELECT "CategoryId" FROM "Categories" WHERE "CategoryId" = $1 AND "IsActive" = true',
          [req.body.parentCategoryId]
        );
        if (!parent.rows.length) {
          return res.status(400).json({ success: false, message: 'Parent category not found.' });
        }
      }
      const created = await query(
        `INSERT INTO "Categories" ("Name", "Slug", "Description", "ParentCategoryId", "ImageUrl", "DisplayOrder")
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [
          req.body.name.trim(),
          slug,
          req.body.description || null,
          req.body.parentCategoryId || null,
          req.body.imageUrl || null,
          req.body.displayOrder ?? 0,
        ]
      );
      res.status(201).json({ success: true, message: 'Category created.', data: created.rows[0] });
    } catch (err) { next(err); }
  }
);

module.exports = router;
