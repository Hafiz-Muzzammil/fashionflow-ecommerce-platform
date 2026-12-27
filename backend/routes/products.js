// Product routes — public catalogue reads + admin writes.
// GET /api/products supports search, category, size, colour, price range,
// sorting and pagination — all in SQL (LIMIT/OFFSET), never in JS.
// POST/PUT (Phase 2): create/edit product + images + variants in ONE
// transaction. Variant stock lives on ProductVariants (size x colour, SKU
// unique); Inventory rows mirror it and stock changes are ledgered.
// DELETE unpublishes (soft-delete) so past orders keep working.
const express = require('express');
const { body } = require('express-validator');
const { query, getClient } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/roles');
const { handleValidation, productValidation } = require('../utils/validators');
const { slugify } = require('../utils/helpers');
const jwt = require('jsonwebtoken');

// CostPrice is internal margin data: only staff with a valid token may see
// it (admin product edit). Public/customer responses strip it entirely.
const STAFF_ROLES = ['Super Admin', 'Store Manager', 'Inventory Manager', 'Order Manager', 'Customer Support'];
function isStaffRequest(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return false;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    return STAFF_ROLES.includes(payload.role);
  } catch { return false; }
}
function stripCost(row) {
  if (!row) return row;
  const { CostPrice, ...rest } = row;
  return rest;
}

const router = express.Router();
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free'];

// Validate the variants array by hand (express-validator nested arrays are
// fiddly; the checks below are explicit and return one clear 400).
// Returns a message string on error, or null when valid.
function validateVariants(variants) {
  if (!Array.isArray(variants) || variants.length === 0) {
    return 'At least one variant (size x colour with stock) is required.';
  }
  const seenSku = new Set();
  const seenCombo = new Set();
  for (const v of variants) {
    if (!v || !SIZES.includes(v.size)) return `Invalid size. Use one of: ${SIZES.join(', ')}.`;
    if (!v.colour || !String(v.colour).trim()) return 'Each variant needs a colour.';
    if (!v.sku || !String(v.sku).trim()) return 'Each variant needs a SKU.';
    if (seenSku.has(String(v.sku).trim())) return `Duplicate SKU in request: ${v.sku}.`;
    if (seenCombo.has(`${v.size}|${String(v.colour).trim().toLowerCase()}`)) {
      return `Duplicate size/colour combination: ${v.size} / ${v.colour}.`;
    }
    seenSku.add(String(v.sku).trim());
    seenCombo.add(`${v.size}|${String(v.colour).trim().toLowerCase()}`);
    if (Number.isNaN(Number(v.price)) || Number(v.price) < 0) return 'Variant price must be 0 or more.';
    if (!Number.isInteger(Number(v.stockQty)) || Number(v.stockQty) < 0) {
      return 'Variant stock must be a whole number, 0 or more.';
    }
    if (v.costPrice !== undefined && v.costPrice !== null && (Number.isNaN(Number(v.costPrice)) || Number(v.costPrice) < 0)) {
      return 'Variant cost price must be 0 or more.';
    }
  }
  return null;
}

function validateImages(images) {
  if (images === undefined) return null;
  if (!Array.isArray(images)) return 'Images must be a list.';
  for (const img of images) {
    if (!img || typeof img.imageUrl !== 'string' || !img.imageUrl.trim()) {
      return 'Each image needs an imageUrl.';
    }
  }
  return null;
}

// Insert one variant + its Inventory mirror + opening ledger entry (tx client).
async function insertVariant(client, productId, v, userId) {
  const created = await client.query(
    `INSERT INTO "ProductVariants" ("ProductId", "Size", "Colour", "ColourHex", "SKU", "Price", "CostPrice", "StockQty")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING "VariantId"`,
    [
      productId,
      v.size,
      String(v.colour).trim(),
      v.colourHex || null,
      String(v.sku).trim(),
      v.price,
      v.costPrice ?? null,
      v.stockQty,
    ]
  );
  const variantId = created.rows[0].VariantId;
  await client.query(
    'INSERT INTO "Inventory" ("VariantId", "QuantityOnHand", "LowStockThreshold") VALUES ($1, $2, 5)',
    [variantId, v.stockQty]
  );
  if (Number(v.stockQty) > 0) {
    await client.query(
      `INSERT INTO "InventoryTransactions" ("VariantId", "TransactionType", "QuantityChange",
       "QuantityAfter", "Reason", "ReferenceType", "CreatedBy")
       VALUES ($1, 'StockIn', $2, $2, 'Opening stock (product created)', 'Product', $3)`,
      [variantId, v.stockQty, userId || null]
    );
  }
  return variantId;
}

async function refreshProductStock(client, productId) {
  await client.query(
    `UPDATE "Products" SET "StockQty" = (SELECT COALESCE(SUM("StockQty"), 0)
     FROM "ProductVariants" WHERE "ProductId" = $1 AND "IsActive" = true),
     "UpdatedAt" = NOW() WHERE "ProductId" = $1`,
    [productId]
  );
}

// GET /api/products?q=&category=&size=&color=&minPrice=&maxPrice=&sort=&page=&limit=
// sort: newest | price-asc | price-desc | popular | bestselling
router.get('/', async (req, res, next) => {
  try {
    const { q, category, size, color, minPrice, maxPrice, sort = 'newest', page = 1, limit = 12, featured, bestseller } = req.query;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(48, Math.max(1, parseInt(limit, 10) || 12));
    const offset = (pageNum - 1) * pageSize;

    const orderBy = {
      'price-asc': 'p."BasePrice" ASC',
      'price-desc': 'p."BasePrice" DESC',
      popular: 'p."ReviewCount" DESC, p."AverageRating" DESC',
      bestselling: 'p."IsBestSeller" DESC, p."ReviewCount" DESC',
      newest: 'p."CreatedAt" DESC',
    }[sort] || 'p."CreatedAt" DESC';

    const where = ['p."IsPublished" = true'];
    const params = [];
    const addParam = (value) => {
      params.push(value);
      return `$${params.length}`;
    };
    if (q) {
      const ph = addParam(`%${q}%`);
      where.push(`(p."Name" ILIKE ${ph} OR p."Description" ILIKE ${ph} OR p."Brand" ILIKE ${ph})`);
    }
    if (category) where.push(`c."Slug" = ${addParam(category)}`);
    if (minPrice) where.push(`p."BasePrice" >= ${addParam(minPrice)}`);
    if (maxPrice) where.push(`p."BasePrice" <= ${addParam(maxPrice)}`);
    if (featured === 'true') where.push('p."IsFeatured" = true');
    if (bestseller === 'true') where.push('p."IsBestSeller" = true');
    if (size || color) {
      // Size/colour matched case-insensitively, as the old collation did.
      where.push(`EXISTS (SELECT 1 FROM "ProductVariants" v WHERE v."ProductId" = p."ProductId"
        AND v."IsActive" = true AND v."StockQty" > 0
        ${size ? `AND v."Size" ILIKE ${addParam(size)}` : ''}
        ${color ? `AND v."Colour" ILIKE ${addParam(color)}` : ''})`);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;

    const countRes = await query(
      `SELECT COUNT(*) AS "total" FROM "Products" p
       JOIN "Categories" c ON c."CategoryId" = p."CategoryId" ${whereSql}`,
      params
    );
    const total = Number(countRes.rows[0].total);

    const listRes = await query(
      `SELECT p.*, c."Name" AS "CategoryName", c."Slug" AS "CategorySlug",
              (SELECT pc."Slug" FROM "Categories" pc WHERE pc."CategoryId" = c."ParentCategoryId") AS "ParentCategorySlug",
              (SELECT i."ImageUrl" FROM "ProductImages" i WHERE i."ProductId" = p."ProductId"
               ORDER BY i."DisplayOrder" LIMIT 1) AS "ImageUrl",
              (SELECT i."ImageUrl" FROM "ProductImages" i WHERE i."ProductId" = p."ProductId"
               ORDER BY i."DisplayOrder" LIMIT 1 OFFSET 1) AS "SecondImageUrl",
              COALESCE((SELECT json_agg(json_build_object(
                         'VariantId', v."VariantId", 'Size', v."Size", 'Colour', v."Colour",
                         'ColourHex', v."ColourHex", 'SKU', v."SKU", 'Price', v."Price",
                         'StockQty', v."StockQty") ORDER BY v."VariantId")
                        FROM "ProductVariants" v
                        WHERE v."ProductId" = p."ProductId" AND v."IsActive" = true),
                       '[]'::json) AS "Variants"
       FROM "Products" p JOIN "Categories" c ON c."CategoryId" = p."CategoryId" ${whereSql}
       ORDER BY ${orderBy} LIMIT $${params.length + 2} OFFSET $${params.length + 1}`,
      [...params, offset, pageSize]
    );
    const rows = isStaffRequest(req) ? listRes.rows : listRes.rows.map(stripCost);
    res.json({ success: true, data: rows, total, page: pageNum, totalPages: Math.ceil(total / pageSize) });
  } catch (err) { next(err); }
});

// GET /api/products/:id — product + images + variants (with live stock)
router.get('/:id', async (req, res, next) => {
  try {
    const product = await query(
      `SELECT p.*, c."Name" AS "CategoryName", c."Slug" AS "CategorySlug",
              (SELECT pc."Slug" FROM "Categories" pc WHERE pc."CategoryId" = c."ParentCategoryId") AS "ParentCategorySlug"
       FROM "Products" p
       JOIN "Categories" c ON c."CategoryId" = p."CategoryId" WHERE p."ProductId" = $1`,
      [req.params.id]
    );
    if (!product.rows.length) return res.status(404).json({ success: false, message: 'Product not found.' });
    const images = await query(
      'SELECT * FROM "ProductImages" WHERE "ProductId" = $1 ORDER BY "DisplayOrder"',
      [req.params.id]
    );
    const variants = await query(
      'SELECT * FROM "ProductVariants" WHERE "ProductId" = $1 AND "IsActive" = true ORDER BY "Colour", "Size"',
      [req.params.id]
    );
    const staff = isStaffRequest(req);
    res.json({ success: true, data: {
      ...(staff ? product.rows[0] : stripCost(product.rows[0])),
      images: images.rows,
      variants: staff ? variants.rows : variants.rows.map(stripCost),
    } });
  } catch (err) { next(err); }
});

// POST /api/products — admin only (Store Manager / Inventory Manager).
// Body: product fields + images? [{imageUrl, altText?, displayOrder?, isPrimary?}]
// + variants[] (required). Image upload lives in routes/admin.js; imageUrl
// strings are stored as given.
router.post('/', authenticateToken, authorizeRoles('Store Manager', 'Inventory Manager'), productValidation, handleValidation, async (req, res, next) => {
  try {
    const variantError = validateVariants(req.body.variants);
    if (variantError) return res.status(400).json({ success: false, message: variantError });
    const imageError = validateImages(req.body.images);
    if (imageError) return res.status(400).json({ success: false, message: imageError });

    const slug = slugify(req.body.slug || req.body.name);
    const clash = await query(
      'SELECT "ProductId" FROM "Products" WHERE "Slug" = $1',
      [slug]
    );
    if (clash.rows.length) {
      return res.status(409).json({ success: false, message: 'A product with this name/slug already exists.' });
    }
    const category = await query(
      'SELECT "CategoryId" FROM "Categories" WHERE "CategoryId" = $1 AND "IsActive" = true',
      [req.body.categoryId]
    );
    if (!category.rows.length) {
      return res.status(400).json({ success: false, message: 'Category not found.' });
    }
    // SKU uniqueness across the whole catalogue (checked before the tx).
    for (const v of req.body.variants) {
      const skuClash = await query(
        'SELECT "VariantId" FROM "ProductVariants" WHERE UPPER("SKU") = UPPER($1)',
        [String(v.sku).trim()]
      );
      if (skuClash.rows.length) {
        return res.status(409).json({ success: false, message: `SKU already exists: ${v.sku}.` });
      }
    }

    let productId;
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const created = await client.query(
        `INSERT INTO "Products" ("Name", "Slug", "Description", "CategoryId", "Brand", "BasePrice",
         "OriginalPrice", "CostPrice", "IsFeatured", "IsBestSeller", "IsNewArrival", "IsPublished")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         RETURNING "ProductId"`,
        [
          req.body.name.trim(),
          slug,
          req.body.description || null,
          req.body.categoryId,
          req.body.brand || 'FashionFlow',
          req.body.basePrice,
          req.body.originalPrice ?? null,
          req.body.costPrice ?? null,
          !!req.body.isFeatured,
          !!req.body.isBestSeller,
          !!req.body.isNewArrival,
          req.body.isPublished !== undefined ? !!req.body.isPublished : true,
        ]
      );
      productId = created.rows[0].ProductId;

      if (Array.isArray(req.body.images)) {
        let order = 0;
        for (const img of req.body.images) {
          await client.query(
            `INSERT INTO "ProductImages" ("ProductId", "ImageUrl", "AltText", "DisplayOrder", "IsPrimary")
             VALUES ($1, $2, $3, $4, $5)`,
            [
              productId,
              img.imageUrl.trim(),
              img.altText || req.body.name.trim(),
              img.displayOrder ?? order,
              img.isPrimary ? true : order === 0,
            ]
          );
          order += 1;
        }
      }
      for (const v of req.body.variants) await insertVariant(client, productId, v, req.user.userId);
      await refreshProductStock(client, productId);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }

    const detail = await query(
      'SELECT * FROM "Products" WHERE "ProductId" = $1',
      [productId]
    );
    res.status(201).json({ success: true, message: 'Product created.', data: detail.rows[0] });
  } catch (err) { next(err); }
});

// PUT /api/products/:id — admin only. Partial product fields; when variants[]
// is sent, each entry is upserted by variantId (update) or inserted (new —
// SKU must be unique). Variants omitted from the request are left untouched
// (never deleted: past orders reference them). When images[] is sent it
// replaces the image set. Stock changes via PUT write an Adjustment ledger.
router.put(
  '/:id',
  authenticateToken,
  authorizeRoles('Store Manager', 'Inventory Manager'),
  [
    body('name').optional().trim().isLength({ min: 3 }).withMessage('Product name is required.'),
    body('categoryId').optional().isInt({ min: 1 }).withMessage('Category is required.'),
    body('basePrice').optional().isFloat({ min: 0 }).withMessage('Price must be 0 or more.'),
    body('originalPrice').optional({ nullable: true }).isFloat({ min: 0 }),
    body('costPrice').optional({ nullable: true }).isFloat({ min: 0 }),
  ],
  handleValidation,
  async (req, res, next) => {
    try {
      const existing = await query(
        'SELECT * FROM "Products" WHERE "ProductId" = $1',
        [req.params.id]
      );
      if (!existing.rows.length) {
        return res.status(404).json({ success: false, message: 'Product not found.' });
      }
      const current = existing.rows[0];
      if (req.body.variants !== undefined) {
        const variantError = validateVariants(req.body.variants);
        if (variantError) return res.status(400).json({ success: false, message: variantError });
      }
      const imageError = validateImages(req.body.images);
      if (imageError) return res.status(400).json({ success: false, message: imageError });
      if (req.body.categoryId) {
        const category = await query(
          'SELECT "CategoryId" FROM "Categories" WHERE "CategoryId" = $1 AND "IsActive" = true',
          [req.body.categoryId]
        );
        if (!category.rows.length) {
          return res.status(400).json({ success: false, message: 'Category not found.' });
        }
      }
      const slug = req.body.name ? slugify(req.body.slug || req.body.name) : current.Slug;
      if (slug !== current.Slug) {
        const clash = await query(
          'SELECT "ProductId" FROM "Products" WHERE "Slug" = $1 AND "ProductId" <> $2',
          [slug, req.params.id]
        );
        if (clash.rows.length) {
          return res.status(409).json({ success: false, message: 'A product with this name/slug already exists.' });
        }
      }

      const client = await getClient();
      try {
        await client.query('BEGIN');
        await client.query(
          `UPDATE "Products" SET "Name" = $2, "Slug" = $3, "Description" = $4,
           "CategoryId" = $5, "Brand" = $6, "BasePrice" = $7,
           "OriginalPrice" = $8, "CostPrice" = $9, "IsFeatured" = $10,
           "IsBestSeller" = $11, "IsNewArrival" = $12, "IsPublished" = $13,
           "UpdatedAt" = NOW() WHERE "ProductId" = $1`,
          [
            req.params.id,
            req.body.name ? req.body.name.trim() : current.Name,
            slug,
            req.body.description !== undefined ? req.body.description : current.Description,
            req.body.categoryId ?? current.CategoryId,
            req.body.brand ?? current.Brand,
            req.body.basePrice ?? current.BasePrice,
            req.body.originalPrice !== undefined ? req.body.originalPrice : current.OriginalPrice,
            req.body.costPrice !== undefined ? req.body.costPrice : current.CostPrice,
            req.body.isFeatured !== undefined ? !!req.body.isFeatured : !!current.IsFeatured,
            req.body.isBestSeller !== undefined ? !!req.body.isBestSeller : !!current.IsBestSeller,
            req.body.isNewArrival !== undefined ? !!req.body.isNewArrival : !!current.IsNewArrival,
            req.body.isPublished !== undefined ? !!req.body.isPublished : !!current.IsPublished,
          ]
        );

        if (Array.isArray(req.body.images)) {
          await client.query(
            'DELETE FROM "ProductImages" WHERE "ProductId" = $1',
            [req.params.id]
          );
          let order = 0;
          for (const img of req.body.images) {
            await client.query(
              `INSERT INTO "ProductImages" ("ProductId", "ImageUrl", "AltText", "DisplayOrder", "IsPrimary")
               VALUES ($1, $2, $3, $4, $5)`,
              [
                req.params.id,
                img.imageUrl.trim(),
                img.altText || current.Name,
                img.displayOrder ?? order,
                img.isPrimary ? true : order === 0,
              ]
            );
            order += 1;
          }
        }

        if (Array.isArray(req.body.variants)) {
          for (const v of req.body.variants) {
            if (v.variantId) {
              const row = await client.query(
                'SELECT * FROM "ProductVariants" WHERE "VariantId" = $1 AND "ProductId" = $2',
                [v.variantId, req.params.id]
              );
              if (!row.rows.length) {
                throw Object.assign(new Error(`Variant ${v.variantId} does not belong to this product.`), { status: 400 });
              }
              const old = row.rows[0];
              if (String(v.sku).trim() !== old.SKU) {
                const skuClash = await client.query(
                  'SELECT "VariantId" FROM "ProductVariants" WHERE UPPER("SKU") = UPPER($1) AND "VariantId" <> $2',
                  [String(v.sku).trim(), v.variantId]
                );
                if (skuClash.rows.length) {
                  throw Object.assign(new Error(`SKU already exists: ${v.sku}.`), { status: 409 });
                }
              }
              const stockDelta = Number(v.stockQty) - Number(old.StockQty);
              await client.query(
                `UPDATE "ProductVariants" SET "Size" = $2, "Colour" = $3, "ColourHex" = $4,
                 "SKU" = $5, "Price" = $6, "CostPrice" = $7, "StockQty" = $8
                 WHERE "VariantId" = $1`,
                [
                  v.variantId,
                  v.size,
                  String(v.colour).trim(),
                  v.colourHex || old.ColourHex,
                  String(v.sku).trim(),
                  v.price,
                  v.costPrice ?? old.CostPrice,
                  v.stockQty,
                ]
              );
              await client.query(
                'UPDATE "Inventory" SET "QuantityOnHand" = $2, "LastUpdated" = NOW() WHERE "VariantId" = $1',
                [v.variantId, v.stockQty]
              );
              if (stockDelta !== 0) {
                await client.query(
                  `INSERT INTO "InventoryTransactions" ("VariantId", "TransactionType", "QuantityChange",
                   "QuantityAfter", "Reason", "ReferenceType", "CreatedBy")
                   VALUES ($1, 'Adjustment', $2, $3, 'Stock adjusted (product edit)', 'Product', $4)`,
                  [v.variantId, stockDelta, v.stockQty, req.user.userId]
                );
              }
            } else {
              await insertVariant(client, Number(req.params.id), v, req.user.userId);
            }
          }
        }
        await refreshProductStock(client, Number(req.params.id));
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
      const detail = await query(
        'SELECT * FROM "Products" WHERE "ProductId" = $1',
        [req.params.id]
      );
      res.json({ success: true, message: 'Product updated.', data: detail.rows[0] });
    } catch (err) { next(err); }
  }
);

// DELETE /api/products/:id — admin only. Soft-delete: unpublish (orders keep working).
router.delete('/:id', authenticateToken, authorizeRoles('Store Manager'), async (req, res, next) => {
  try {
    await query(
      'UPDATE "Products" SET "IsPublished" = false WHERE "ProductId" = $1',
      [req.params.id]
    );
    res.json({ success: true, message: 'Product unpublished.' });
  } catch (err) { next(err); }
});

module.exports = router;
