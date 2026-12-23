import pg from 'pg';

const { Pool } = pg;

export function createPool(databaseUrl) {
  if (typeof databaseUrl !== 'string' || databaseUrl.trim().length === 0) {
    throw new Error('DATABASE_URL is required to create a PostgreSQL pool');
  }
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  pool.on('error', (err) => {
    // Log safely without connection strings, credentials, or crashing the process.
    const code = err && typeof err.code === 'string' ? ` (${err.code})` : '';
    console.error(`PostgreSQL idle client error${code}`);
  });

  return pool;
}

export async function checkDatabaseReady(pool) {
  if (!pool) return false;
  try {
    const result = await pool.query('SELECT 1 AS ok');
    return result.rows.length === 1 && result.rows[0].ok === 1;
  } catch {
    // Never log connection strings or credentials.
    return false;
  }
}
