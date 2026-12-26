# FashionFlow — Free Live Deploy (step by step, Rs 0)

This guide puts FashionFlow live on the internet using **only free plans**.
Nothing here asks for a card or a paid upgrade. If any screen tries to sell
you a paid plan, stop and choose the **Free** option instead — every step
below works on free.

| Part | Free service | What it does |
|---|---|---|
| Database | **Neon** (free Postgres) | Stores products, orders, users — the live data |
| Backend API | **Render** (free web service) | Runs `backend/` (Node + Express) |
| Frontend | **Cloudflare Pages** (free) | Builds and hosts `frontend/` (React + Vite) |
| Product images | **Cloudinary** (free) | Stores uploaded product images permanently |
| Code | **GitHub** (free, private repo) | Render + Cloudflare deploy from here |

**Do the steps in this exact order.** Each step produces a value the next
step needs: database first, then the backend URL, then the frontend URL,
then CORS last. Skipping ahead is the number-one cause of "site opens but
nothing loads".

**You create every account yourself** with your own email. Nobody needs
your passwords — never share a password, a `DATABASE_URL`, a `JWT_SECRET`,
a Gmail App Password or a Cloudinary secret with anyone, and never commit
them to GitHub.

> **Honest expectations before you start** (details in Step 8):
> Render's free backend **sleeps after ~15 minutes** with no visitors, and
> the first visit after that takes **about a minute** to wake up. That is
> normal free-tier behaviour, not a bug. The live database on Neon is
> **separate** from your local SQL Server data — local orders/products do
> not appear live automatically.

---

## Step 1 — Neon: free Postgres database

1. Go to **neon.tech** → **Sign up** (free, no card). Verify your email.
2. Click **Create project** (or **New Project**).
   - Project name: `fashionflow`
   - Postgres version: leave the default.
   - Region: pick the one closest to Pakistan if offered (e.g. an Asia /
     Singapore / Mumbai region); otherwise leave the default.
   - Plan: **Free**. Do not upgrade.
3. After creation Neon shows a **connection string**. It looks like:
   `postgresql://USER:PASSWORD@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`
   - Copy the **whole** string, including `?sslmode=require` at the end.
   - If you closed that screen: project dashboard → **Connect** (or
     **Connection Details**) shows it again. Choose the **direct**
     connection string if asked.
   - Save it somewhere private (a note only you can see). This is your
     `DATABASE_URL` in Step 3. Treat it like a password.
4. **You do not need to load any tables yourself.** The backend
   initializes its own database on first startup: when it boots against
   this empty Neon database (Step 3) it sees the tables are missing and
   automatically runs the schema + demo seed bundled in
   `backend/db-init/`. On every later restart it sees the tables exist
   and does nothing — existing data is never re-seeded or wiped.
   - The Render logs in Step 3 will show
     `[DB] Initializing database ...` then
     `[DB] Database ready (initialized) ...` on first boot, and
     `[DB] Database ready (existing) ...` after that.
   - Manual loading is only an optional fallback: Neon dashboard →
     **SQL Editor**, paste all of `database/schema-postgres.sql`, Run,
     then all of `database/seed-postgres.sql`, Run (schema first, seed
     second). You should not need this.
5. Quick check (after Step 3): Neon dashboard → **Tables** should list
   the FashionFlow tables (users, products, orders, …) once the backend
   has booted once.

✅ You now have: a live empty database + its `DATABASE_URL`. The backend
fills it automatically on first boot in Step 3.

---

## Step 2 — GitHub: push this deploy copy to a new private repo

Render and Cloudflare Pages both deploy from GitHub, so the code goes
there first.

1. Go to **github.com** → sign in (or create a free account).
2. Click **+ → New repository**.
   - Repository name: `fashionflow`
   - Visibility: **Private** (recommended — the seed file contains demo
     account password hashes; private keeps strangers out).
   - Do **not** tick "Add a README" / ".gitignore" / licence — this folder
     already has them, and an auto-created file causes a push conflict.
   - Click **Create repository**. GitHub shows push commands — keep the
     tab open.
3. On your computer, open a terminal **inside this deploy folder** (the
   folder that contains `backend/`, `frontend/`, `render.yaml`):
   ```bash
   git init
   git add .
   git status
   ```
4. **Before committing, read the `git status` list.** You must NOT see:
   - any real `.env` file (`backend/.env`, `frontend/.env`) — only
     `.env.example` files may appear;
   - `node_modules/` folders;
   - `frontend/dist/`;
   - `backend/uploads/`.
   The root `.gitignore` already excludes all of these. If a real `.env`
   still shows up, stop: do not commit it. (It means the file was added
   before the ignore rule existed — run `git rm --cached backend/.env`
   and check `git status` again.)
5. Commit and push (replace `YOUR-USERNAME` with your GitHub username):
   ```bash
   git commit -m "FashionFlow free deploy copy"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/fashionflow.git
   git push -u origin main
   ```
   GitHub will ask you to sign in in the browser the first time — that is
   normal; use your own account.
6. Refresh the GitHub repo page: you should see `backend/`, `frontend/`,
   `database/`, `docs/`, `render.yaml`, `README.md`. No `.env`.

✅ You now have: code on GitHub that both hosts can deploy from.
From now on, **every `git push` to `main` redeploys** the backend and the
frontend automatically.

---

## Step 3 — Render: free backend web service

First generate your `JWT_SECRET` on your computer (any terminal with Node):

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Copy the long random string it prints. You will paste it into Render
below. Never reuse an example value from any file, and never commit it.

### Option A — Blueprint (recommended, uses `render.yaml`)

1. Go to **render.com** → **Get Started / Sign up** (free). Signing up
   **with GitHub** is easiest — it connects your repos in one step.
2. Dashboard → **New +** → **Blueprint**.
3. Connect / select your `fashionflow` GitHub repo. Render finds
   `render.yaml` in the repo root automatically.
4. Render shows one service, `fashionflow-api`, on the **Free** plan, and
   asks for the environment variables marked `sync: false`. Fill them
   from the table below. For `CORS_ORIGIN` put a temporary placeholder
   `http://localhost:5173` for now — you will replace it in Step 6 when
   the frontend URL exists.
5. Click **Apply / Create**. The first deploy takes a few minutes.

### Option B — Manual web service (same result, no Blueprint)

1. Render dashboard → **New +** → **Web Service** → connect the
   `fashionflow` repo.
2. Settings:
   - Name: `fashionflow-api` (this becomes part of your URL — if the name
     is taken, Render adds a suffix; note your real URL).
   - Region: closest to Pakistan if offered, else default.
   - Branch: `main`
   - **Root Directory: `backend`**
   - Runtime: **Node**
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type / Plan: **Free** — do not pick a paid plan.
   - Health Check Path (under Advanced, if shown): `/api/health`
3. Add every environment variable from the table below
   (**Environment** section on the same page, or later under
   service → **Environment**).
4. Click **Create Web Service**.

### Environment variables for Render (exact names)

Type these names **exactly** — one typo and the backend cannot connect.

| Name | Value | Where the value comes from |
|---|---|---|
| `NODE_ENV` | `production` | Type it exactly like this |
| `DATABASE_URL` | Neon connection string ending `?sslmode=require` | Step 1, Neon → Connect |
| `JWT_SECRET` | The long random string you generated above | Your terminal (command above) |
| `CORS_ORIGIN` | `http://localhost:5173` for now → real Pages URL in Step 6 | Step 5 gives the real value |
| `EMAIL_USER` | Gmail address that sends order emails (or leave blank for now) | Step 7 |
| `EMAIL_APP_PASSWORD` | 16-character Gmail App Password (or blank for now) | Step 7 / `docs/NOTIFICATIONS.md` |
| `NOTIFY_EMAIL` | Owner inbox where order emails arrive (or blank) | Step 7 |
| `CLOUDINARY_CLOUD_NAME` | From Cloudinary dashboard | Step 4 |
| `CLOUDINARY_API_KEY` | From Cloudinary dashboard | Step 4 |
| `CLOUDINARY_API_SECRET` | From Cloudinary dashboard | Step 4 |

Notes:

- **Do NOT set `PORT`.** Render sets it automatically and the backend
  reads it. Setting your own PORT breaks the deploy.
- Optional extras the code also understands: `JWT_EXPIRES_IN=7d`,
  `STORE_NAME=FashionFlow`, `PAYMENT_MODE=mock`. The defaults are fine;
  add them only if you want to change them.
- If you deploy before Step 4/Step 7, leave the Cloudinary/email values
  blank and add them later under service → **Environment** → **Save** —
  Render redeploys automatically after saving.

### Test the backend

1. Wait until the Render service status says **Live** (first build: a few
   minutes). Your backend URL is shown at the top, like
   `https://fashionflow-api.onrender.com` — **copy your real URL**, it
   may have a suffix.
2. Open in your browser:
   `https://fashionflow-api.onrender.com/api/health`
   (with your real service name).
3. You should see JSON like
   `{"success":true,"message":"FashionFlow API is running.","database":"ready",...}`.
   `"database":"ready"` means the backend found (or automatically
   created) the tables + demo seed on first boot. If it says
   `"database":"error"`, open Render **Logs** and look for
   `[DB] Database initialization FAILED:` — usually a wrong
   `DATABASE_URL`. Fix it under **Environment**, save, redeploy.
   - First open after a sleep can take ~1 minute — wait, then refresh.
   - If you get an error page instead, open Render → your service →
     **Logs** and read the last lines: a `DATABASE_URL` typo or a missing
     `?sslmode=require` is the usual cause. Fix it under **Environment**,
     save, and let it redeploy.

✅ You now have: a live API URL. Keep it copied — Step 5 needs it.

---

## Step 4 — Cloudinary: free product-image storage

**Why this is not optional on Render:** Render's free disk is temporary.
Images uploaded to the backend itself are **deleted whenever the service
restarts or wakes from sleep**. Cloudinary's free account stores the
images permanently and serves them by URL, so product photos survive.

1. Go to **cloudinary.com** → **Sign up for free** (no card). Verify your
   email. Choose the **Free** plan if asked.
2. Open the Cloudinary **Dashboard**. It shows three values:
   - **Cloud name**
   - **API Key**
   - **API Secret** (click to reveal)
3. In Render → `fashionflow-api` → **Environment**, set:
   - `CLOUDINARY_CLOUD_NAME` = cloud name
   - `CLOUDINARY_API_KEY` = API key
   - `CLOUDINARY_API_SECRET` = API secret
4. Click **Save Changes** — Render redeploys automatically. Wait for
   **Live** again and re-check `/api/health`.

Keep the API secret private like a password. It goes only into Render's
Environment — never into GitHub, never into the frontend.

✅ Product images uploaded in Admin will now persist.

---

## Step 5 — Cloudflare Pages: free frontend

1. Go to **dash.cloudflare.com** → sign up free (no card needed for Pages).
2. Left sidebar → **Workers & Pages** → **Create** → **Pages** tab →
   **Connect to Git**.
3. Connect GitHub and select your `fashionflow` repo. (If GitHub asks
   which repos Cloudflare may see, allow just `fashionflow`.)
4. Build settings — type them exactly:
   - Project name: `fashionflow` (this becomes your URL:
     `https://fashionflow.pages.dev`; if taken, Cloudflare adds a suffix —
     note your real URL).
   - Production branch: `main`
   - Framework preset: **Vite** if offered, otherwise **None** — either
     way, check the next three fields yourself:
   - **Root directory: `frontend`**
   - **Build command: `npm run build`**
   - **Build output directory: `dist`**
5. Environment variable (expand **Environment variables** on the same
   setup page; if you miss it, add it later under project → **Settings →
   Environment variables → Production**, then redeploy):
   - Name: `VITE_API_URL`
   - Value: your Render URL from Step 3 **plus `/api`**, no trailing
     slash. Example: `https://fashionflow-api.onrender.com/api`
     (use your real Render service name).
   - `frontend/src/api/client.js` already reads `VITE_API_URL` — no code
     change needed. Vite bakes it in at build time, so if you ever change
     it, redeploy the frontend for the change to take effect.
6. Click **Save and Deploy**. The first build takes a couple of minutes.
7. When it finishes, open your Pages URL (e.g.
   `https://fashionflow.pages.dev`). The shop should load.
   - **Do not panic if products do not load yet** and/or a "Demo mode"
     banner shows: the backend does not trust this new frontend address
     yet. That is exactly what Step 6 fixes. (Also give the backend a
     minute to wake if it was asleep, then refresh.)
   - Deep links like `/shop` and `/admin` work on refresh because
     `frontend/public/_redirects` sends every route to `index.html`
     (React Router SPA fallback) — it is already in the repo and copied
     into the build automatically.

✅ You now have: a live frontend URL. Copy it exactly — Step 6 needs it.

---

## Step 6 — Connect them: set CORS_ORIGIN on Render

The backend only answers browser calls from the one origin in
`CORS_ORIGIN`. Until you set it to the real frontend URL, the live site
cannot load products, log in, or place orders.

1. Render → `fashionflow-api` → **Environment**.
2. Edit `CORS_ORIGIN` and set it to your exact Cloudflare Pages URL from
   Step 5 — **no trailing slash, no path**:
   - ✅ `https://fashionflow.pages.dev`
   - ❌ `https://fashionflow.pages.dev/` (trailing slash breaks it)
   - ❌ `fashionflow.pages.dev` (missing `https://` breaks it)
3. **Save Changes.** Render redeploys automatically (a minute or two).
4. Open your Pages URL again and refresh:
   - Products from the Neon database should load.
   - The **"Demo mode" banner must be gone.** Banner still showing =
     frontend still cannot reach the API: re-check `VITE_API_URL` on
     Cloudflare (Step 5) and `CORS_ORIGIN` here, character by character,
     then refresh once more (backend may just be waking up).
5. Click around: Shop, a product page, refresh the browser on `/shop`
   (must not 404), and open `/admin` (must show the login/dashboard, not
   an error page).

Note: only this one production origin is allowed. Cloudflare **preview**
URLs (the per-commit links) will not be able to call the API — test on
the main `*.pages.dev` URL. If you add a custom domain later (Step 8),
update `CORS_ORIGIN` to that domain the same way.

✅ The store is live and connected.

---

## Step 7 — First login, passwords, and email notifications

Do this **immediately** after Step 6, before sharing the link with anyone.
The seed created demo staff accounts so you can log in the first time —
anyone who knows those demo passwords could open your Admin until you
change them.

1. Open `https://your-site.pages.dev/admin` and log in as the demo
   **Super Admin** using **the demo password from your local README**
   (it is deliberately not printed in this deploy copy or anywhere in
   the GitHub repo).
2. Follow **`docs/DELIVERY-CHECKLIST.md`** from the top, in order:
   - **Change my password** (Super Admin) to the owner's own password;
     log out and back in to prove the new one works and the demo one
     fails.
   - Admin → **Staff & roles** → **Reset password** for every staff
     member (Store Manager, Inventory Manager, Order Manager, Customer
     Support). Hand each person only their own password, privately.
   - Store settings (real name, phone, delivery charges), then remove /
     replace the demo products, coupons, orders and customers before
     real trading, exactly as the checklist describes.
   - The checklist's local steps translate to live like this:
     `backend/.env` = Render → **Environment**; "restart the backend" =
     saving Environment values (Render redeploys itself); database backup
     = Neon dashboard backups/branches (Step 8).
3. **Email notifications** (order emails to the owner; the Admin bell
   already works without this):
   1. Follow `docs/NOTIFICATIONS.md` to create a Gmail **App Password**
      (needs 2-Step Verification on that Google account; it is **not**
      the normal Gmail password).
   2. Render → **Environment**, set:
      - `EMAIL_USER` = the Gmail address that sends the emails
      - `EMAIL_APP_PASSWORD` = the 16-character App Password
      - `NOTIFY_EMAIL` = the owner's inbox where order emails should
        arrive
   3. **Save Changes**, wait for **Live**, then place a test order on the
      live site: the Admin bell must show it and the email must arrive
      (check Spam the first time).
4. Final proof before handover: place one full test order, move it in
   Admin Pending → Confirmed → Processing → Shipped → Delivered, upload
   one product image and confirm it still shows after refreshing, and
   confirm every demo password now fails to log in.

✅ The store is safe to share.

---

## Step 8 — Honest free-tier limits (read this, no surprises later)

Free is genuinely free here, but it has edges. Plan around them instead
of discovering them in front of a customer:

- **Render free backend sleeps.** After ~15 minutes with no requests the
  service sleeps; the next visitor waits **about a minute** while it
  wakes (the page may show the Demo-mode banner or a loading state on
  that first hit — a refresh after it wakes shows the real store).
  Free instance: **512 MB RAM**, shared CPU, limited free hours per
  month — plenty for one small store, not built for heavy traffic.
  There is no free "always awake" switch; paid plans are the only way to
  remove the sleep, and this setup deliberately does not use them.
- **Neon free Postgres** has a storage cap (roughly half a GB per
  project) and a monthly compute allowance, and the database
  **scales to zero** when idle — the first query after idle is slower,
  then it is fast again. Product images live on Cloudinary, not in the
  database, which keeps database growth slow (orders/users are small
  text rows). Check Neon dashboard → Usage now and then; if you ever
  approach the cap, that is a good-problem conversation, not a surprise
  bill — free plan does not charge you.
- **Cloudflare Pages free** is generous for a shop frontend: static
  hosting with very high request/bandwidth allowances and a few hundred
  builds per month. Normal store use will not touch these limits.
- **Cloudinary free** includes a monthly credit allowance for storage /
  bandwidth / transformations. A clothing catalogue of normal product
  photos fits comfortably; uploading huge uncompressed photos wastes it —
  resize photos before upload.
- **Live data ≠ local data.** Neon is a brand-new database seeded from
  `seed-postgres.sql`. Your local SQL Server products/orders/customers do
  **not** sync to it. Enter real products once in the live Admin (or ask
  your developer about a one-time data move) — after that, the live Admin
  is the single source of truth.
- **Uploads without Cloudinary vanish.** Already covered in Step 4, but
  it bears repeating: if the `CLOUDINARY_*` values are ever removed,
  newly uploaded images will disappear on the next Render restart.
- **Backups:** Neon keeps point-in-time history on the free plan for a
  limited window (check the dashboard's Backup/Restore section for the
  current window). Before big changes (bulk deletes, re-seeding), create
  a Neon **branch** as a snapshot you can return to.
- **Custom domain (optional, later):** you can attach a domain you own
  to Cloudflare Pages for free (Pages → your project → **Custom
  domains**) — buying the domain itself is the only possible cost, and
  it is not required; `*.pages.dev` works. After attaching one, update
  Render's `CORS_ORIGIN` to the new domain (Step 6) or the site will
  stop loading data.
- **Updating the live site:** push to GitHub `main` → Render and
  Cloudflare redeploy automatically. Changing a Render Environment value
  also redeploys the backend. Changing `VITE_API_URL` needs a frontend
  redeploy (Cloudflare → Deployments → Retry/Redeploy, or push a commit).

### If something does not work — check in this order

1. `https://YOUR-RENDER-SERVICE.onrender.com/api/health` in the browser.
   No JSON after ~1 minute → Render → **Logs**; usually `DATABASE_URL`.
2. Frontend loads but Demo-mode banner / no products → `VITE_API_URL`
   (Cloudflare, must end `/api`) and `CORS_ORIGIN` (Render, exact Pages
   URL, no trailing slash). Fix, redeploy the side you changed, refresh.
3. Login fails for everyone → check `/api/health` shows
   `"database":"ready"` and Render Logs show `[DB] Database ready ...`
   (the backend seeds itself on first boot; a `"database":"error"`
   means `DATABASE_URL` is wrong), or passwords were already changed
   (Step 7). Do not re-run the seed manually on a store with real
   orders.
4. Product image uploads but later disappears → Cloudinary values
   missing/wrong on Render (Step 4).
5. Order placed, bell shows it, no email → `EMAIL_*` / `NOTIFY_EMAIL`
   values or Gmail App Password (Step 7, `docs/NOTIFICATIONS.md`).

---

## What was deliberately NOT used

- **No Vercel.** Its free Hobby plan does not allow commercial use, and
  this is a client's selling store — Cloudflare Pages free has no such
  restriction for this use.
- **No paid plan, card, or trial anywhere.** Neon Free, Render Free,
  Cloudflare Pages Free, Cloudinary Free, GitHub Free. If a screen asks
  for payment details, you have clicked a paid option — go back and pick
  Free.
- **No secrets in git.** Real values live only in Render's Environment
  settings and your own private notes. `.env` files are git-ignored;
  only `.env.example` templates are committed.
