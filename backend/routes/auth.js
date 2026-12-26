// Auth routes — register, login, me, change-password.
// Passwords are bcrypt-hashed; login returns a JWT (7d by default).
// Rate limit on login: max 5 attempts / 15 min per IP (brute-force guard).
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { pool, query, getClient } = require('../config/db');
const { authenticateToken } = require('../middleware/auth');
const { handleValidation, registerValidation, loginValidation } = require('../utils/validators');
const { body } = require('express-validator');
const { resolveCustomerId } = require('../utils/helpers');
const { notifyAdmins } = require('../utils/notifications');

const router = express.Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false });

function signToken(user) {
  return jwt.sign(
    { userId: user.UserId, email: user.Email, role: user.RoleName, customerId: user.CustomerId || null },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

// POST /api/auth/register — creates a Customer login + Customers row.
router.post('/register', registerValidation, handleValidation, async (req, res, next) => {
  try {
    const { fullName, email, password, phone } = req.body;
    // Case-insensitive email match (the old collation was case-insensitive).
    const existing = await query(
      'SELECT "UserId" FROM "Users" WHERE LOWER("Email") = LOWER($1)',
      [email]
    );
    if (existing.rows.length) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }
    const hash = await bcrypt.hash(password, 10);
    let userId;
    let customerId;
    const client = await getClient();
    try {
      await client.query('BEGIN');
      const role = await client.query(
        'SELECT "RoleId" FROM "Roles" WHERE "RoleName" = $1',
        ['Customer']
      );
      const userRes = await client.query(
        `INSERT INTO "Users" ("FullName", "Email", "PasswordHash", "Phone", "RoleId")
         VALUES ($1, $2, $3, $4, $5) RETURNING "UserId"`,
        [fullName, email, hash, phone || null, role.rows[0].RoleId]
      );
      userId = userRes.rows[0].UserId;
      const custRes = await client.query(
        `INSERT INTO "Customers" ("UserId", "FullName", "Email", "Phone")
         VALUES ($1, $2, $3, $4) RETURNING "CustomerId"`,
        [userId, fullName, email, phone || null]
      );
      customerId = custRes.rows[0].CustomerId;
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
    // Best-effort admin notification, after commit (never blocks signup).
    await notifyAdmins({
      title: 'New customer registered',
      message: `${fullName} (${email}) created a customer account.`,
      type: 'Customer',
      referenceId: customerId,
      customerId,
    });
    const user = { UserId: userId, Email: email, RoleName: 'Customer', CustomerId: customerId };
    res.status(201).json({ success: true, message: 'Account created.', token: signToken(user), user });
  } catch (err) { next(err); }
});

// POST /api/auth/login — staff and customers use the same endpoint.
router.post('/login', loginLimiter, loginValidation, handleValidation, async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const result = await query(
      `SELECT u."UserId", u."FullName", u."Email", u."PasswordHash", u."IsActive", r."RoleName",
              c."CustomerId"
       FROM "Users" u JOIN "Roles" r ON r."RoleId" = u."RoleId"
       LEFT JOIN "Customers" c ON c."UserId" = u."UserId"
       WHERE LOWER(u."Email") = LOWER($1)`,
      [email]
    );
    const user = result.rows[0];
    if (!user || !user.IsActive) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }
    if (!(await bcrypt.compare(password, user.PasswordHash))) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }
    await query('UPDATE "Users" SET "LastLoginAt" = NOW() WHERE "UserId" = $1', [user.UserId]);
    res.json({ success: true, token: signToken(user), user: { userId: user.UserId, fullName: user.FullName, email: user.Email, role: user.RoleName, customerId: user.CustomerId } });
  } catch (err) { next(err); }
});

// GET /api/auth/me — current user from the JWT.
router.get('/me', authenticateToken, (req, res) => res.json({ success: true, data: req.user }));

// POST /api/auth/change-password
router.post('/change-password', authenticateToken,
  require('express-validator').body('currentPassword').notEmpty(),
  require('express-validator').body('newPassword').isLength({ min: 8 }),
  handleValidation, async (req, res, next) => {
    try {
      const result = await query(
        'SELECT "PasswordHash" FROM "Users" WHERE "UserId" = $1',
        [req.user.userId]
      );
      const user = result.rows[0];
      if (!user || !(await bcrypt.compare(req.body.currentPassword, user.PasswordHash))) {
        return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
      }
      const hash = await bcrypt.hash(req.body.newPassword, 10);
      await query(
        'UPDATE "Users" SET "PasswordHash" = $2 WHERE "UserId" = $1',
        [req.user.userId, hash]
      );
      res.json({ success: true, message: 'Password changed successfully.' });
    } catch (err) { next(err); }
  });

// ---- Profile + saved addresses (Phase 3) ---------------------------------
// The customer profile (Users + Customers rows) and Addresses CRUD live
// here because they belong to the logged-in account, not to staff CRM.
// All queries are parameterized; every address is ownership-checked
// against the resolved CustomerId.

const addressValidation = [
  body('fullName').trim().isLength({ min: 3 }).withMessage('Full name is required.'),
  body('phone').trim().isLength({ min: 10 }).withMessage('A valid phone number is required.'),
  body('addressLine1').trim().isLength({ min: 5 }).withMessage('Address line 1 is required.'),
  body('addressLine2').optional().trim(),
  body('city').trim().isLength({ min: 2 }).withMessage('City is required.'),
  body('postalCode').optional().trim(),
  body('province').optional().trim(),
  body('isDefault').optional().isBoolean(),
];

async function requireCustomer(req, res) {
  const customerId = await resolveCustomerId(pool, req.user);
  if (!customerId) {
    res.status(403).json({ success: false, message: 'A customer account is required.' });
    return null;
  }
  return customerId;
}

// PUT /api/auth/profile — update own name/phone (Users + Customers).
router.put('/profile', authenticateToken,
  [
    body('fullName').trim().isLength({ min: 3 }).withMessage('Full name is required.'),
    body('phone').optional().trim(),
  ],
  handleValidation, async (req, res, next) => {
    try {
      const fullName = req.body.fullName.trim();
      const phone = req.body.phone ? String(req.body.phone).trim() : null;
      await query(
        'UPDATE "Users" SET "FullName" = $2, "Phone" = $3 WHERE "UserId" = $1',
        [req.user.userId, fullName, phone]
      );
      const customerId = await resolveCustomerId(pool, req.user);
      if (customerId) {
        await query(
          'UPDATE "Customers" SET "FullName" = $2, "Phone" = $3 WHERE "CustomerId" = $1',
          [customerId, fullName, phone]
        );
      }
      res.json({
        success: true,
        message: 'Profile updated.',
        data: { userId: req.user.userId, fullName, email: req.user.email, role: req.user.role, customerId, phone: req.body.phone || null },
      });
    } catch (err) { next(err); }
  });

// GET /api/auth/addresses — own saved addresses, default first.
router.get('/addresses', authenticateToken, async (req, res, next) => {
  try {
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    const result = await query(
      'SELECT * FROM "Addresses" WHERE "CustomerId" = $1 ORDER BY "IsDefault" DESC, "CreatedAt" DESC',
      [customerId]
    );
    res.json({ success: true, data: result.rows });
  } catch (err) { next(err); }
});

// POST /api/auth/addresses — add one. Making it default clears the old default.
router.post('/addresses', authenticateToken, addressValidation, handleValidation, async (req, res, next) => {
  try {
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    if (req.body.isDefault === true || req.body.isDefault === 'true') {
      await query(
        'UPDATE "Addresses" SET "IsDefault" = false WHERE "CustomerId" = $1',
        [customerId]
      );
    }
    const created = await query(
      `INSERT INTO "Addresses" ("CustomerId", "FullName", "Phone", "AddressLine1", "AddressLine2",
       "City", "PostalCode", "Province", "IsDefault")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [
        customerId,
        req.body.fullName.trim(),
        String(req.body.phone).trim(),
        req.body.addressLine1.trim(),
        req.body.addressLine2 ? String(req.body.addressLine2).trim() : null,
        req.body.city.trim(),
        req.body.postalCode ? String(req.body.postalCode).trim() : null,
        req.body.province ? String(req.body.province).trim() : null,
        req.body.isDefault === true || req.body.isDefault === 'true',
      ]
    );
    res.status(201).json({ success: true, message: 'Address added.', data: created.rows[0] });
  } catch (err) { next(err); }
});

// PUT /api/auth/addresses/:id — edit own address (ownership-checked).
router.put('/addresses/:id', authenticateToken, addressValidation, handleValidation, async (req, res, next) => {
  try {
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    if (req.body.isDefault === true || req.body.isDefault === 'true') {
      await query(
        'UPDATE "Addresses" SET "IsDefault" = false WHERE "CustomerId" = $1',
        [customerId]
      );
    }
    const updated = await query(
      `UPDATE "Addresses" SET "FullName" = $3, "Phone" = $4, "AddressLine1" = $5,
       "AddressLine2" = $6, "City" = $7, "PostalCode" = $8,
       "Province" = $9, "IsDefault" = $10
       WHERE "AddressId" = $1 AND "CustomerId" = $2 RETURNING *`,
      [
        req.params.id,
        customerId,
        req.body.fullName.trim(),
        String(req.body.phone).trim(),
        req.body.addressLine1.trim(),
        req.body.addressLine2 ? String(req.body.addressLine2).trim() : null,
        req.body.city.trim(),
        req.body.postalCode ? String(req.body.postalCode).trim() : null,
        req.body.province ? String(req.body.province).trim() : null,
        req.body.isDefault === true || req.body.isDefault === 'true',
      ]
    );
    if (!updated.rows.length) {
      return res.status(404).json({ success: false, message: 'Address not found.' });
    }
    res.json({ success: true, message: 'Address updated.', data: updated.rows[0] });
  } catch (err) { next(err); }
});

// DELETE /api/auth/addresses/:id — delete own address (ownership-checked).
router.delete('/addresses/:id', authenticateToken, async (req, res, next) => {
  try {
    const customerId = await requireCustomer(req, res);
    if (!customerId) return;
    const deleted = await query(
      'DELETE FROM "Addresses" WHERE "AddressId" = $1 AND "CustomerId" = $2',
      [req.params.id, customerId]
    );
    if (deleted.rowCount === 0) {
      return res.status(404).json({ success: false, message: 'Address not found.' });
    }
    res.json({ success: true, message: 'Address deleted.' });
  } catch (err) { next(err); }
});

module.exports = router;
