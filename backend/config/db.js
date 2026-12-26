// PostgreSQL connection pool (singleton) — pg driver.
// Schema uses quoted PascalCase identifiers ("Users", "UserId", ...), so
// every query in routes/utils must quote table/column names and use
// positional parameters ($1, $2, ...) — never string-concatenated SQL.
// Exports: { pool, query, getClient }.
//   query(text, params) -> pg result ({ rows, rowCount })
//   getClient()         -> pooled client for transactions
//                          (BEGIN/COMMIT/ROLLBACK, release() in finally)
const { Pool, types } = require('pg');
require('dotenv').config();

// NUMERIC (1700) and BIGINT/int8 (20) come back from pg as strings by
// default. The old driver returned JS numbers for money/count columns and
// the API's JSON shape depends on that, so parse them back to numbers.
// (Aggregates are still wrapped in Number() at use sites as a belt-and-
// braces measure; values here are prices/counts, well within float range.)
types.setTypeParser(1700, (value) => parseFloat(value));
types.setTypeParser(20, (value) => parseInt(value, 10));

function buildConfig() {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const needsSsl =
      databaseUrl.includes('sslmode=require') ||
      databaseUrl.includes('neon.tech') ||
      process.env.NODE_ENV === 'production';
    return {
      connectionString: databaseUrl,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      max: 10,
      idleTimeoutMillis: 30000,
    };
  }
  // Local development fallback.
  return {
    host: process.env.PGHOST || 'localhost',
    port: parseInt(process.env.PGPORT || '5432', 10),
    database: process.env.PGDATABASE || 'fashionflow',
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    max: 10,
    idleTimeoutMillis: 30000,
  };
}

const pool = new Pool(buildConfig());

// An idle client erroring (e.g. the host drops the connection) must not
// crash the process; pg removes the bad client from the pool itself.
pool.on('error', (err) => {
  console.error('[DB] Idle client error:', err.message);
});

function query(text, params) {
  return pool.query(text, params);
}

function getClient() {
  return pool.connect();
}

module.exports = { pool, query, getClient };
