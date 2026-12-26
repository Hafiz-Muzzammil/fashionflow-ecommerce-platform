// Email notifications — free Gmail SMTP via nodemailer.
//
// Configured entirely from backend/.env:
//   EMAIL_USER          Gmail address that SENDS the notifications
//   EMAIL_APP_PASSWORD  Gmail App Password (16 characters, NOT the
//                       normal Gmail password; needs 2-Step Verification)
//   NOTIFY_EMAIL        where notifications ARRIVE (falls back to
//                       EMAIL_USER when unset)
//   STORE_NAME          optional display name for the From header
//
// If EMAIL_USER / EMAIL_APP_PASSWORD are blank, email is simply OFF:
// sendNotificationEmail() resolves silently and the admin bell
// notifications keep working on their own.
//
// BEST-EFFORT BY DESIGN: this never throws. An email failure (wrong
// app password, no internet, Gmail limit) is logged in one line and
// swallowed, so it can never break an order, a registration, a
// review, or the database notification.
const nodemailer = require('nodemailer');

let transporter = null;
let configuredFor = null;

function getTransporter() {
  const user = (process.env.EMAIL_USER || '').trim();
  const pass = (process.env.EMAIL_APP_PASSWORD || '').trim();
  if (!user || !pass) return null;

  // Rebuild if the credentials changed (e.g. .env edited + restart
  // is normal, but this also keeps tests honest).
  const key = `${user}:${pass.length}`;
  if (!transporter || configuredFor !== key) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user, pass },
    });
    configuredFor = key;
  }
  return transporter;
}

function isEmailConfigured() {
  return Boolean(
    (process.env.EMAIL_USER || '').trim() &&
      (process.env.EMAIL_APP_PASSWORD || '').trim()
  );
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function sendNotificationEmail({ subject, text }) {
  try {
    const transport = getTransporter();
    if (!transport) {
      console.log('[Email] Email notifications are off (EMAIL_USER / EMAIL_APP_PASSWORD not set in .env).');
      return false;
    }

    const fromUser = (process.env.EMAIL_USER || '').trim();
    const to = (process.env.NOTIFY_EMAIL || '').trim() || fromUser;
    const storeName = (process.env.STORE_NAME || 'FashionFlow').trim();
    const safeSubject = String(subject || 'FashionFlow notification').slice(0, 200);
    const safeText = String(text || '');

    await transport.sendMail({
      from: `"${storeName}" <${fromUser}>`,
      to,
      subject: safeSubject,
      text: safeText,
      html:
        `<div style="font-family: Arial, sans-serif; color: #111; line-height: 1.6;">` +
        `<h2 style="margin: 0 0 8px;">${escapeHtml(safeSubject)}</h2>` +
        `<p style="margin: 0; white-space: pre-line;">${escapeHtml(safeText)}</p>` +
        `</div>`,
    });
    console.log(`[Email] Notification email sent to ${to}: ${safeSubject}`);
    return true;
  } catch (err) {
    console.error('[Email] Could not send notification email:', err.message);
    return false;
  }
}

module.exports = { sendNotificationEmail, isEmailConfigured };
