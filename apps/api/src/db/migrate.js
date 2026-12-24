import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool } from './client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '../../prisma/migrations');

const MIGRATION_LOCK_ID = 839_201_947;

export async function runMigrations(pool, migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  const client = await pool.connect();
  let lockAcquired = false;
  let releaseErr;

  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID]);
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        checksum   TEXT
      )
    `);
    await client.query(
      'ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT'
    );

    const entries = await fs.readdir(migrationsDir, { withFileTypes: true });
    const migrationDirs = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

    const appliedResult = await client.query('SELECT name, checksum FROM schema_migrations');
    const applied = new Map(appliedResult.rows.map((row) => [row.name, row.checksum ?? null]));
    const newlyApplied = [];

    for (const dirName of migrationDirs) {
      const sqlPath = path.join(migrationsDir, dirName, 'migration.sql');
      let sql;
      try {
        sql = await fs.readFile(sqlPath, 'utf8');
      } catch (err) {
        if (err && err.code === 'ENOENT') {
          if (applied.has(dirName)) continue;
          throw new Error(`Migration directory "${dirName}" is missing migration.sql`);
        }
        throw err;
      }

      const checksum = createHash('sha256').update(sql, 'utf8').digest('hex');

      if (applied.has(dirName)) {
        const storedChecksum = applied.get(dirName);
        if (storedChecksum !== null && storedChecksum !== checksum) {
          throw new Error(
            `Migration checksum mismatch for "${dirName}": expected ${storedChecksum}, got ${checksum}`
          );
        }
        continue;
      }

      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)',
          [dirName, checksum]
        );
        await client.query('COMMIT');
        newlyApplied.push(dirName);
      } catch (err) {
        releaseErr = err;
        try {
          await client.query('ROLLBACK');
        } catch {
          // Ignore rollback failure so the original migration error is preserved.
        }
        throw err;
      }
    }

    return newlyApplied;
  } catch (err) {
    releaseErr = releaseErr ?? err;
    throw err;
  } finally {
    if (lockAcquired) {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID]);
      } catch (unlockErr) {
        releaseErr = releaseErr ?? unlockErr;
      }
    }
    client.release(releaseErr);
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const envPath = new URL('../../.env', import.meta.url);
  if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required to run migrations.');
    process.exit(1);
  }

  const pool = createPool(databaseUrl);
  try {
    const applied = await runMigrations(pool);
    console.log(
      applied.length > 0
        ? `Applied migrations: ${applied.join(', ')}`
        : 'No pending migrations.'
    );
  } catch (err) {
    console.error(`Migration failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
