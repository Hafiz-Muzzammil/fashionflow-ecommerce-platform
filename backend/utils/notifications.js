// Admin notifications — broadcast rows in the Notifications table
// (UserId NULL = visible to every staff member in the admin bell),
// plus an optional email copy to the owner (utils/email.js).
//
// BEST-EFFORT BY DESIGN: notifyAdmins() never throws. A notification
// failure must NEVER break an order, a registration, or a review — the
// main action has already committed by the time this is called. Callers
// invoke it AFTER their transaction commits and simply await it; on
// failure it logs and returns false.
//
// The email copy is FIRE-AND-FORGET: it is started after the database
// insert attempt but not awaited, so a slow Gmail SMTP round-trip can
// never slow down the order/registration/review response. Its own
// errors are caught inside sendNotificationEmail().
//
// Read state is shared: one broadcast row, so when one staff member marks
// it read it is read for everyone. That matches the existing schema
// (per-user read receipts would need a separate table — see
// docs/NOTIFICATIONS.md).
const { query } = require('../config/db');
const { sendNotificationEmail } = require('./email');

async function notifyAdmins({ title, message, type = 'System', referenceId = null, customerId = null }) {
  const safeTitle = String(title || 'Notification').slice(0, 200);
  const safeMessage = String(message || '').slice(0, 1000);
  let saved = false;

  try {
    await query(
      `INSERT INTO "Notifications" ("UserId", "CustomerId", "Title", "Message", "Type", "ReferenceId")
       VALUES (NULL, $1, $2, $3, $4, $5)`,
      [
        customerId || null,
        safeTitle,
        safeMessage,
        String(type || 'System').slice(0, 50),
        referenceId || null,
      ]
    );
    saved = true;
  } catch (err) {
    console.error('[Notifications] Could not create notification:', err.message);
  }

  // Email copy to the owner — fire and forget, never blocks the caller
  // and never affects the database notification above. If email is not
  // configured in .env this resolves silently.
  sendNotificationEmail({
    subject: safeTitle,
    text: `${safeMessage}\n\nOpen the admin panel for full details.`,
  }).catch(() => {});

  return saved;
}

module.exports = { notifyAdmins };
