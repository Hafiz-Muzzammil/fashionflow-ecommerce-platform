// Customer management (CRM) — staff only (Store Manager / Customer Support;
// Super Admin bypasses via authorizeRoles). Totals are computed live from
// Orders with SQL aggregates — the cached Customers.TotalOrders/TotalSpent
// columns are only a convenience and are NOT trusted here.
//   totalOrders = non-cancelled orders (Returned orders still happened)
//   totalSpent  = Delivered orders only (money actually earned)
const express = require('express');
const { body } = require('express-validator');
const { query, getClient } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { authorizeRoles } = require('../middleware/roles');
const { handleValidation } = require('../utils/validators');

const router = express.Router();
router.use(authenticateToken, authorizeRoles('Store Manager', 'Customer Support'));

const AGGREGATES = `
  (SELECT COUNT(*)::int FROM "Orders" o WHERE o."CustomerId" = c."CustomerId"
     AND o."OrderStatus" NOT IN ('Cancelled')) AS "TotalOrders",
  (SELECT COALESCE(SUM(o."TotalAmount"), 0)::float8 FROM "Orders" o WHERE o."CustomerId" = c."CustomerId"
     AND o."OrderStatus" = 'Delivered') AS "TotalSpent",
  (SELECT MAX(o."CreatedAt") FROM "Orders" o WHERE o."CustomerId" = c."CustomerId") AS "LastOrderAt"`;

// GET /api/customers — list with search (?q= name/email/phone), status filter
// (?isActive=true|false) and pagination.
router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const { q, isActive } = req.query;
    const where = [];
    const params = [];
    if (q) {
      params.push(`%${q}%`);
      where.push(`(c."FullName" ILIKE $${params.length} OR c."Email" ILIKE $${params.length} OR c."Phone" ILIKE $${params.length})`);
    }
    if (isActive === 'true' || isActive === 'false') {
      params.push(isActive === 'true');
      where.push(`c."IsActive" = $${params.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const totalRes = await query(
      `SELECT COUNT(*) AS "total" FROM "Customers" c ${whereSql}`,
      params
    );
    const total = Number(totalRes.rows[0].total);
    const list = await query(
      `SELECT c."CustomerId", c."FullName", c."Email", c."Phone", c."Gender", c."IsActive",
              c."CreatedAt", ${AGGREGATES}
       FROM "Customers" c ${whereSql} ORDER BY c."CreatedAt" DESC
       LIMIT $${params.length + 2} OFFSET $${params.length + 1}`,
      [...params, (page - 1) * limit, limit]
    );
    res.json({ success: true, data: list.rows, total, page, totalPages: Math.ceil(total / limit) });
  } catch (err) { next(err); }
});

// GET /api/customers/:id — profile + addresses + order history + totals.
router.get('/:id', async (req, res, next) => {
  try {
    const customer = await query(
      `SELECT c.*, ${AGGREGATES} FROM "Customers" c WHERE c."CustomerId" = $1`,
      [req.params.id]
    );
    if (!customer.rows.length) {
      return res.status(404).json({ success: false, message: 'Customer not found.' });
    }
    const addresses = await query(
      'SELECT * FROM "Addresses" WHERE "CustomerId" = $1 ORDER BY "IsDefault" DESC, "CreatedAt" DESC',
      [req.params.id]
    );
    const orders = await query(
      `SELECT o.*, (SELECT COUNT(*)::int FROM "OrderItems" oi WHERE oi."OrderId" = o."OrderId") AS "ItemCount"
       FROM "Orders" o WHERE o."CustomerId" = $1 ORDER BY o."CreatedAt" DESC
       LIMIT 20`,
      [req.params.id]
    );
    res.json({
      success: true,
      data: { ...customer.rows[0], addresses: addresses.rows, orders: orders.rows },
    });
  } catch (err) { next(err); }
});

// PUT /api/customers/:id/status — block / unblock. Body: { isActive: boolean }.
// Blocking also deactivates the linked login (Users.IsActive) so a blocked
// customer cannot sign in.
router.put(
  '/:id/status',
  [body('isActive').isBoolean().withMessage('isActive must be true or false.')],
  handleValidation,
  async (req, res, next) => {
    try {
      const client = await getClient();
      try {
        await client.query('BEGIN');
        const updated = await client.query(
          'UPDATE "Customers" SET "IsActive" = $2, "UpdatedAt" = NOW() WHERE "CustomerId" = $1',
          [req.params.id, (req.body.isActive === true || req.body.isActive === 'true')]
        );
        if (updated.rowCount === 0) {
          await client.query('ROLLBACK');
          return res.status(404).json({ success: false, message: 'Customer not found.' });
        }
        await client.query(
          `UPDATE "Users" SET "IsActive" = $2
           WHERE "UserId" = (SELECT "UserId" FROM "Customers" WHERE "CustomerId" = $1)`,
          [req.params.id, (req.body.isActive === true || req.body.isActive === 'true')]
        );
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
      const customer = await query(
        `SELECT c.*, ${AGGREGATES} FROM "Customers" c WHERE c."CustomerId" = $1`,
        [req.params.id]
      );
      res.json({
        success: true,
        message: (req.body.isActive === true || req.body.isActive === 'true') ? 'Customer account activated.' : 'Customer account blocked.',
        data: customer.rows[0],
      });
    } catch (err) { next(err); }
  }
);

module.exports = router;
