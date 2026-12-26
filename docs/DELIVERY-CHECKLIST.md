# FashionFlow — Real Client Delivery Checklist

Work through this list **in order** before handing the store to the client.
Nothing here costs money. Passwords are chosen by the owner in the UI —
nobody else should know them, and they are never written in code or docs.

> **Honest warning first:** `database/seed.sql` still creates the demo
> accounts with the well-known demo passwords on a fresh install (that is
> how you log in the first time). Steps 1 and 2 below are therefore
> **mandatory immediately after install** — a store left on demo passwords
> can be opened by anyone who has seen this project. The login page no
> longer displays any demo credentials.

## 0. Before you start

- [ ] Backend and frontend running, website opens with **no** "Demo mode"
      banner (banner = backend not connected = you would be editing sample
      data on this device, not the real store).
- [ ] Take a database backup first (see step 8) so any mistake is undoable.

## 1. Change the Super Admin (owner) password — first thing

- [ ] Log in once with the demo Super Admin account, using the demo
      password from your local setup notes / local README (it is not
      printed in this deploy copy).
- [ ] In Admin, click **Change my password** (top of the dashboard, every
      staff role has this button).
- [ ] Enter the current (demo) password, then the owner's own new password
      (minimum 8 characters; longer is better) twice, and save.
- [ ] Log out and log back in with the **new** password to prove it works.
      The old demo password must now fail.

## 2. Set every staff member's real password

- [ ] Still logged in as Super Admin, open **Admin → Staff & roles**.
- [ ] For each staff member (Store Manager, Inventory Manager, Order
      Manager, Customer Support), click **Reset password**, choose that
      person's password (min 8 characters), confirm, and save.
- [ ] Hand each person **only their own** password, in person or by a
      private message — never a shared list, never in a group chat.
- [ ] Tell each staff member to change it again themselves with
      **Change my password** after their first login, so even the owner
      does not know their final password.
- [ ] The demo Customer account is sample data — it disappears when demo
      customers are cleared in step 5. Real customers register themselves
      and choose their own passwords; staff never set customer passwords.

## 3. Change the JWT secret

- [ ] Open `backend/.env` and replace `JWT_SECRET` with a long random
      string (40+ characters, letters/numbers/symbols). Anyone with this
      secret can forge logins, so it must not stay the example value.
- [ ] Restart the backend (`Ctrl + C`, then `npm run dev` in `backend`).
- [ ] Note: changing the secret logs everybody out (old tokens stop
      working). That is expected and good at delivery time.

## 4. Store settings

- [ ] Admin → **Settings**: real store name, store email, store phone,
      store address.
- [ ] Delivery charge and free-delivery threshold set to the client's
      real rates; currency PKR (or the client's currency).
- [ ] COD on/off as agreed; online payment stays sandbox/off until a real
      gateway is contracted — do not promise live card payments.
- [ ] Return/refund, shipping and privacy policy text filled in.
- [ ] Facebook/Instagram URLs if the client has them.

## 5. Remove demo catalogue and demo history

The seed contains sample products, categories, coupons, customers, orders,
reviews and newsletter emails so the store can be demonstrated. Before
real trading:

- [ ] Add the client's real categories and products first (Admin →
      Categories, Products & stock), with real prices, cost prices, sizes,
      colours and stock. Then unpublish or delete the demo products.
- [ ] Delete or deactivate the demo coupons (`WELCOME10`, `FLAT500`,
      `EID20`) in Admin → Coupons unless the client wants those offers.
- [ ] Clear demo orders/customers/reviews so reports start from zero.
      Two safe ways — **backup first either way (step 8)**:
      1. **Fresh start (cleanest for a brand-new store):** drop and
         recreate the database from `database/schema.sql`, then load only
         roles/permissions/settings and the staff accounts (ask your
         developer; do not re-run the full demo seed on the live store).
         Then repeat steps 1–2 for the new accounts.
      2. **Delete in place (keeps products you already entered):** in
         SSMS, delete child rows before parent rows so foreign keys do
         not block you, in this order: `Notifications`,
         `OrderStatusHistory`, `Payments`, `OrderItems`, `Reviews`,
         `Orders`, `CartItems`, `Carts`, `Wishlists`, `Addresses`,
         then demo rows in `Customers` (keep real registered customers),
         and demo `NewsletterSubscribers`. Example pattern (adjust the
         WHERE clause to demo data only):
         ```sql
         -- BACKUP FIRST. Demo rows only — check the WHERE clause twice.
         DELETE FROM Notifications;
         DELETE FROM OrderStatusHistory;
         DELETE FROM Payments;
         DELETE FROM OrderItems;
         DELETE FROM Reviews;
         DELETE FROM Orders;
         ```
         If a delete is blocked by a foreign key, you missed a child
         table — delete from that table first, never disable constraints
         on the live database.
- [ ] Place one real test order end to end, process it in Admin, then
      cancel it, to prove checkout, stock, bell and email all work.

## 6. Email notifications

- [ ] In `backend/.env` set `EMAIL_USER` (sending Gmail),
      `EMAIL_APP_PASSWORD` (16-character Gmail App Password, **not** the
      normal Gmail password; needs 2-Step Verification — see
      `docs/NOTIFICATIONS.md`), and `NOTIFY_EMAIL` (the owner's inbox
      where order emails should arrive).
- [ ] Restart the backend and place a test order; confirm the email
      arrives (check Spam the first time) and the Admin bell shows it.

## 7. Final checks before handover

- [ ] Login page shows no demo accounts (it should be a clean form).
- [ ] Every demo password fails to log in.
- [ ] Each staff role sees only its own tabs (log in as each role once).
- [ ] Homepage hero, products, prices and phone number are the client's.
- [ ] Client knows: how to add a product, process an order to Delivered,
      adjust stock, read reports, and change their own password.

## 8. Backups and secrets — ongoing habits

- [ ] **Database backup:** in SSMS, right-click `FashionFlowDB` →
      Tasks → Back Up, save the `.bak` file somewhere safe (not only on
      the same laptop). Do this before every big change and on a regular
      schedule (weekly at minimum once real orders arrive).
- [ ] **Never share `backend/.env`** — it holds the database password,
      the JWT secret and the Gmail App Password. Never send it by email
      or chat, never commit it to Git, never include it in a zip you
      hand over. The client copy gets its own `.env` made from
      `backend/.env.example`.
- [ ] Product images uploaded locally live in `backend/uploads/` — back
      that folder up with the database, or images will be missing after
      a restore.
- [ ] If a staff member leaves, Super Admin resets that account's
      password in Staff & roles immediately.
