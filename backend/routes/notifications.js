// Admin notification routes — the bell in the admin dashboard.
// Staff only (any role except Customer): Super Admin, Store Manager,
// Inventory Manager, Order Manager, Customer Support.
// Notifications are broadcast rows (UserId NULL) created by
// utils/notifications.js on new orders, cancellations, returns, new
// customer registrations and new reviews. A staff member also sees any
// rows addressed to them personally (UserId = their id, e.g. seed data).
// Read state is shared across staff — see docs/NOTIFICATIONS.md.
const express = require('express');
const { query } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { authorizeStaff } = require('../middleware/roles');

const router = express.Router();
router.use(authenticateToken, authorizeStaff);

// Rows this staff member may see: broadcasts + personally addressed.
// $1 is always the staff member's user id in the queries below.
const VISIBLE = '("UserId" IS NULL OR "UserId" = $1)';

// GET /api/notifications — latest 50, newest first.
router.get('/', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT "NotificationId", "UserId", "CustomerId", "Title", "Message", "Type",
              "ReferenceId", "IsRead", "CreatedAt"
       FROM "Notifications" WHERE ${VISIBLE}
       ORDER BY "CreatedAt" DESC, "NotificationId" DESC LIMIT 50`,
      [req.user.userId]
    );
    res.json({ success: true, data: result.rows });
  } catch (err) { next(err); }
});

// GET /api/notifications/unread-count — polled by the admin bell.
router.get('/unread-count', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT COUNT(*) AS "unread" FROM "Notifications"
       WHERE ${VISIBLE} AND "IsRead" = false`,
      [req.user.userId]
    );
    res.json({ success: true, data: { unread: Number(result.rows[0].unread) } });
  } catch (err) { next(err); }
});

// PATCH /api/notifications/read-all — mark everything visible as read.
router.patch('/read-all', async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE "Notifications" SET "IsRead" = true WHERE ${VISIBLE} AND "IsRead" = false`,
      [req.user.userId]
    );
    res.json({ success: true, message: 'All notifications marked as read.', data: { updated: result.rowCount } });
  } catch (err) { next(err); }
});

// PATCH /api/notifications/:id/read — mark one as read.
router.patch('/:id/read', async (req, res, next) => {
  try {
    const result = await query(
      `UPDATE "Notifications" SET "IsRead" = true
       WHERE "NotificationId" = $2 AND ${VISIBLE}`,
      [req.user.userId, req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    res.json({ success: true, message: 'Notification marked as read.' });
  } catch (err) { next(err); }
});

module.exports = router;
