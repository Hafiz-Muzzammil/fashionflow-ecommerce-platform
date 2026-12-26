// FashionFlow API — entry point.
// Run: npm run dev  (or: npm start). Health check: GET /api/health
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { errorHandler, notFound } = require('./middleware/errorHandler');
const { initializeDatabase } = require('./config/initDb');

// Database init state, reported by /api/health:
// 'pending' -> 'ready' (existing or freshly initialized) | 'error'
let databaseState = 'pending';

const app = express();

// Security headers + JSON parsing + CORS (allow-list from env;
// CORS_ORIGIN may be one origin or a comma-separated list of origins)
const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(helmet());
app.use(express.json({ limit: '1mb' }));
app.use(
  cors({
    origin: corsOrigins,
    credentials: true,
  })
);

// Global rate limit: 300 requests / 15 min per IP (Phase 6: raised from
// 100 — the storefront legitimately bursts past 100 on one shop visit,
// because the catalogue is enriched with one detail call per product.
// Auth routes keep their own stricter 5-attempt limit in routes/auth.js.)
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false }));

// Health check (no auth) — used by the frontend / uptime checks
app.get('/api/health', (req, res) =>
  res.json({
    success: true,
    message: 'FashionFlow API is running.',
    database: databaseState,
    time: new Date().toISOString(),
  })
);

// Local product images uploaded via POST /api/admin/upload when Cloudinary
// env vars are not set (multer, disk). Served at /images/<filename>. With
// Cloudinary configured, uploads return hosted URLs and this stays unused.
const path = require('path');
app.use('/images', express.static(path.join(__dirname, 'uploads', 'images')));

// Routes (Phase 2: auth + products GET are implemented; the rest are
// structured skeletons whose handlers land in Phase 2–5 — see each file)
app.use('/api/auth', require('./routes/auth'));
app.use('/api/products', require('./routes/products'));
app.use('/api/categories', require('./routes/categories'));
app.use('/api/cart', require('./routes/cart'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/coupons', require('./routes/coupons'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/wishlist', require('./routes/wishlist'));
app.use('/api/reviews', require('./routes/reviews'));
app.use('/api/newsletter', require('./routes/newsletter'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/admin', require('./routes/admin'));

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

// Initialize the database before serving traffic: on an empty database
// (fresh Neon project) this creates tables + demo seed automatically;
// on an existing database it is a no-op. If init fails we still listen
// so /api/health can report database: "error" (see config/initDb.js).
async function start() {
  try {
    await initializeDatabase();
    databaseState = 'ready';
  } catch (err) {
    databaseState = 'error';
    console.error('[DB] Database initialization FAILED:', err.message);
    console.error('[DB] Check DATABASE_URL, then restart/redeploy to retry. Server starting anyway so /api/health can report the error.');
  }
  app.listen(PORT, () => console.log(`[FashionFlow] API running on http://localhost:${PORT}`));
}

start();
