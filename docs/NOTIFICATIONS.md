# FashionFlow — Admin Notifications

The owner/manager no longer has to keep refreshing the orders page.
When something important happens in the store, a notification is saved
in the database, shown on the bell icon in the admin dashboard, and
emailed to the owner (see the email section below).

## What triggers a notification

| Event | Title example | Type | Clicking it opens |
|---|---|---|---|
| New order placed | `New order FF-20261216-0001` | `Order` | Orders tab |
| Order cancelled (by customer or staff) | `Order FF-… cancelled` | `Order` | Orders tab |
| Return processed | `Return processed for FF-…` | `Order` | Orders tab |
| New customer registered | `New customer registered` | `Customer` | Customers tab |
| New review submitted (pending approval) | `New review waiting for approval` | `Review` | Dashboard (no reviews tab yet) |

Messages include the useful detail, e.g. who ordered and the total in
Rs. Notifications are **best-effort**: they are written after the order /
registration / review has already committed, and a notification failure
is logged but can never break or undo the main action. A retried
checkout (idempotency replay) does not notify twice.

## How the owner/manager sees it

- Log in with any staff account (Super Admin, Store Manager, Inventory
  Manager, Order Manager, Customer Support) and open **Admin**.
- The **bell icon** in the header shows a red badge with the unread
  count. It refreshes itself every 30 seconds while the admin page is
  open — no page reload needed.
- Click the bell for the latest 50 notifications, newest first. Unread
  ones are highlighted with a red dot. **Mark all read** clears the
  badge; clicking a single notification marks it read and jumps to the
  relevant tab (Orders / Customers / Dashboard).
- Read state is **shared**: notifications are broadcast rows
  (`UserId = NULL` in the `Notifications` table), so when one staff
  member marks one read, it is read for everyone. Per-person read
  receipts would need an extra table — a possible future upgrade.
- In **demo mode** (backend not running) the bell is disabled and shows
  no data. Notifications only exist when the live API + database are
  connected; nothing is invented on the device.

API (staff-only, JWT required):

- `GET /api/notifications` — latest 50
- `GET /api/notifications/unread-count`
- `PATCH /api/notifications/:id/read`
- `PATCH /api/notifications/read-all`

## Email notifications (wired — free Gmail SMTP)

Every notification above is **also emailed** to the owner, so he hears
about an order even when the admin page is closed. This uses free
Gmail SMTP (`backend/utils/email.js`, nodemailer) and is configured
entirely in `backend/.env` — no email address is hardcoded in code:

```ini
EMAIL_USER=your-sending-gmail@gmail.com
EMAIL_APP_PASSWORD=your-16-character-app-password
NOTIFY_EMAIL=owner-email@example.com
STORE_NAME=FashionFlow
```

- `EMAIL_USER` — the Gmail address that **sends** the notifications.
- `EMAIL_APP_PASSWORD` — a Gmail **App Password**, not the normal
  Gmail password (see steps below).
- `NOTIFY_EMAIL` — where notifications **arrive**. Leave it blank to
  receive them at `EMAIL_USER` itself.
- If `EMAIL_USER` / `EMAIL_APP_PASSWORD` are blank, email is simply
  **off** and the admin bell notifications keep working on their own.
- Email is best-effort and fire-and-forget: a wrong app password, no
  internet, or a Gmail limit is logged in the backend terminal and can
  never break an order or slow its response down.
- Gmail's free sending limit is roughly **500 emails/day**, far more
  than a small store's daily orders.

### Creating the Gmail App Password (one time, ~2 minutes)

1. Sign in to the sending Gmail account at
   [myaccount.google.com](https://myaccount.google.com).
2. **Security → 2-Step Verification** — turn it **on** if it is not
   already (App Passwords only exist with 2-Step Verification on).
3. **Security → App passwords** (or search "App passwords" in the
   Google Account search bar).
4. Create one for **Mail** (name it e.g. `FashionFlow`). Google shows
   a **16-character password** once — copy it.
5. Paste it into `backend/.env` as `EMAIL_APP_PASSWORD` (spaces in
   the displayed password can be removed), set `EMAIL_USER` and
   `NOTIFY_EMAIL`, then **restart the backend**
   (`Ctrl + C`, then `npm run dev` in the `backend` folder).
6. Test: place a test order on the website. The notification email
   should arrive within a minute, and the backend terminal logs
   `[Email] Notification email sent to …`. If it logs an error
   instead, the app password is wrong — create a fresh one and check
   the `.env` lines have no spaces or quotes around the values.

## How real businesses also notify (remaining channels — honest status)

The in-dashboard bell and email are what is built. Larger stores
usually add one or more of these channels too. **These are not wired
up**, because each needs payment or a deployed site:
1. **WhatsApp** — very effective in Pakistan, but the official WhatsApp
   Business API is **paid** (per-conversation pricing via Meta or a
   provider like Twilio). Unofficial free workarounds break WhatsApp's
   terms and get numbers banned, so they are not used. Only add this if
   the client explicitly approves the cost.
2. **SMS** — also **paid** per message through a gateway (e.g. Twilio
   or a local Pakistani SMS provider). Same rule: only with the
   client's explicit approval of the cost.
3. **Browser/phone push notifications** — free in principle (Web Push),
   but they require the site to be **deployed on HTTPS** with a service
   worker, and each staff member must grant permission in their
   browser. Not possible on `localhost` demo runs; revisit after
   deployment.

With email configured, the owner no longer needs to keep the admin
dashboard open — order emails arrive on his phone. The bell remains
the in-dashboard record for all staff.
