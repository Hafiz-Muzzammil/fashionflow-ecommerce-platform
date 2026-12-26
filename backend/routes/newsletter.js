// Newsletter — public subscribe endpoint (no login needed).
// POST /api/newsletter { email } — validated, duplicate-safe: subscribing
// twice returns success with "already subscribed", and a previously
// unsubscribed address is re-activated instead of erroring. No email is
// ever sent from here; this only stores the subscriber (Phase 5).
const express = require('express');
const { body } = require('express-validator');
const { query } = require('../config/db');
const { handleValidation } = require('../utils/validators');

const router = express.Router();

router.post(
  '/',
  [body('email').isEmail().withMessage('A valid email address is required.').normalizeEmail()],
  handleValidation,
  async (req, res, next) => {
    try {
      const email = req.body.email;
      // Case-insensitive match (the old collation was case-insensitive).
      const existing = await query(
        'SELECT "SubscriberId", "IsActive" FROM "NewsletterSubscribers" WHERE LOWER("Email") = LOWER($1)',
        [email]
      );
      if (existing.rows.length) {
        if (!existing.rows[0].IsActive) {
          await query(
            'UPDATE "NewsletterSubscribers" SET "IsActive" = true, "SubscribedAt" = NOW() WHERE LOWER("Email") = LOWER($1)',
            [email]
          );
          return res.json({ success: true, message: 'Welcome back — you are subscribed again.' });
        }
        return res.json({ success: true, message: 'You are already subscribed.', alreadySubscribed: true });
      }
      await query(
        'INSERT INTO "NewsletterSubscribers" ("Email") VALUES ($1)',
        [email]
      );
      res.status(201).json({ success: true, message: 'Thanks for subscribing!' });
    } catch (err) { next(err); }
  }
);

module.exports = router;
