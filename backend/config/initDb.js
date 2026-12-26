// First-boot database initialization.
//
// On startup the backend checks whether the "Users" table exists:
//   - Missing  -> run db-init/schema-postgres.sql then
//                 db-init/seed-postgres.sql, in one transaction.
//   - Present  -> do nothing. Existing data is never re-seeded or wiped,
//                 so restarts and redeploys are always safe.
//
// This removes the manual Neon SQL Editor paste step during deploy:
// point DATABASE_URL at an empty Neon database, deploy the backend,
// and the tables + demo seed appear on first boot.
//
// Safety:
//   - A session-level Postgres advisory lock serializes initialization,
//     so two instances (or a restart racing a slow first boot) cannot
//     run schema/seed at the same time or duplicate seed rows. The
//     "Users exists?" check is repeated inside the lock.
//   - Schema + seed run in a single transaction: if either fails,
//     everything rolls back and the next boot retries from empty.
//     (The schema file starts with DROP TABLE IF EXISTS for manual
//     re-runs; it is only ever executed here when "Users" is absent,
//     i.e. on an empty database, so it cannot drop live data.)
//
// Failure policy (chosen): init errors are logged loudly as
// "[DB] Database initialization FAILED: ..." and the HTTP server still
// starts, so GET /api/health can report database: "error" instead of
// the process crash-looping silently on the host. Fix DATABASE_URL
// and restart/redeploy to retry.
const fs = require('fs');
const path = require('path');
const { getClient } = require('./db');

const INIT_DIR = path.join(__dirname, '..', 'db-init');
const LOCK_KEY_1 = 20261216; // arbitrary, FashionFlow-specific
const LOCK_KEY_2 = 1;

async function usersTableExists(client) {
  const { rows } = await client.query(
    `SELECT to_regclass('"Users"') IS NOT NULL AS exists`
  );
  return rows[0].exists;
}

async function initializeDatabase() {
  const client = await getClient();
  try {
    // Serialize first-boot init across instances/restarts.
    await client.query('SELECT pg_advisory_lock($1, $2)', [LOCK_KEY_1, LOCK_KEY_2]);
    try {
      if (await usersTableExists(client)) {
        console.log('[DB] Database ready (existing) — tables found, skipping initialization.');
        return { initialized: false };
      }

      console.log('[DB] Initializing database — "Users" table not found, running schema + seed...');
      const schemaSql = fs.readFileSync(path.join(INIT_DIR, 'schema-postgres.sql'), 'utf8');
      const seedSql = fs.readFileSync(path.join(INIT_DIR, 'seed-postgres.sql'), 'utf8');

      await client.query('BEGIN');
      try {
        await client.query(schemaSql);
        await client.query(seedSql);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      }

      console.log('[DB] Database ready (initialized) — schema + seed applied.');
      return { initialized: true };
    } finally {
      await client
        .query('SELECT pg_advisory_unlock($1, $2)', [LOCK_KEY_1, LOCK_KEY_2])
        .catch(() => {});
    }
  } finally {
    client.release();
  }
}

module.exports = { initializeDatabase };
