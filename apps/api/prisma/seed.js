import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPool } from '../src/db/client.js';

const __filename = fileURLToPath(import.meta.url);
const ALLOWED_ENVS = new Set(['development', 'test']);

// Fixture importer is a separate local service identity ('fixture-importer'),
// NOT a human membership in the memberships table.
export async function seedDatabase(pool, env = process.env.APP_ENV) {
  if (!ALLOWED_ENVS.has(env)) {
    throw new Error(
      `Refusing to seed: APP_ENV must be "development" or "test" (got "${env ?? ''}")`
    );
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Companies
    const primaryCo = await client.query(
      `INSERT INTO companies (code, display_name, time_zone, currency, active)
       VALUES ($1, $2, 'Asia/Kolkata', 'INR', TRUE)
       ON CONFLICT (code) DO UPDATE SET display_name = EXCLUDED.display_name
       RETURNING id`,
      ['VYAPAAR-01', 'VyapaarOne']
    );
    const altCo = await client.query(
      `INSERT INTO companies (code, display_name, time_zone, currency, active)
       VALUES ($1, $2, 'Asia/Kolkata', 'INR', TRUE)
       ON CONFLICT (code) DO UPDATE SET display_name = EXCLUDED.display_name
       RETURNING id`,
      ['MERIDIAN-02', 'Meridian Retail']
    );

    const primaryCoId = primaryCo.rows[0].id;
    const altCoId = altCo.rows[0].id;

    // Branches & Godowns
    const primaryMainBranch = await client.query(
      `INSERT INTO branches (company_id, code, name, active)
       VALUES ($1, 'MAIN', 'Main Branch', TRUE)
       ON CONFLICT (company_id, code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [primaryCoId]
    );
    await client.query(
      `INSERT INTO godowns (company_id, branch_id, code, name, active)
       VALUES ($1, $2, 'A', 'Yard A', TRUE)
       ON CONFLICT (company_id, code) DO UPDATE SET name = EXCLUDED.name`,
      [primaryCoId, primaryMainBranch.rows[0].id]
    );

    const altMainBranch = await client.query(
      `INSERT INTO branches (company_id, code, name, active)
       VALUES ($1, 'MAIN', 'Main Branch', TRUE)
       ON CONFLICT (company_id, code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [altCoId]
    );
    await client.query(
      `INSERT INTO godowns (company_id, branch_id, code, name, active)
       VALUES ($1, $2, 'Z', 'Yard Z', TRUE)
       ON CONFLICT (company_id, code) DO UPDATE SET name = EXCLUDED.name`,
      [altCoId, altMainBranch.rows[0].id]
    );

    // Variants for VYAPAAR-01
    await client.query(
      `INSERT INTO variants (company_id, sku, brand, category, base_unit, active)
       VALUES
         ($1, 'T12', 'VyapaarOne Core', 'TMT', 'kg', TRUE),
         ($1, 'C50', 'VyapaarOne Supply', 'Cement', 'bag', TRUE)
       ON CONFLICT (company_id, sku) DO UPDATE SET base_unit = EXCLUDED.base_unit`,
      [primaryCoId]
    );

    // Party for VYAPAAR-01
    await client.query(
      `INSERT INTO parties (company_id, code, legal_name, kind, active)
       VALUES ($1, 'D01', 'Apex Traders', 'customer', TRUE)
       ON CONFLICT (company_id, code) DO UPDATE SET legal_name = EXCLUDED.legal_name`,
      [primaryCoId]
    );

    // Users (synthetic human identities only)
    const usersToSeed = [
      ['fixture-owner', 'Fixture Owner'],
      ['fixture-accountant', 'Fixture Accountant'],
      ['fixture-other-owner', 'Fixture Other Owner'],
      ['fixture-disabled', 'Fixture Disabled Owner'],
      ['fixture-unauth', 'Fixture Unassigned User'],
    ];

    const userIds = new Map();
    for (const [authSubject, displayName] of usersToSeed) {
      const res = await client.query(
        `INSERT INTO users (auth_subject, display_name)
         VALUES ($1, $2)
         ON CONFLICT (auth_subject) DO UPDATE SET display_name = EXCLUDED.display_name
         RETURNING id`,
        [authSubject, displayName]
      );
      userIds.set(authSubject, res.rows[0].id);
    }

    // Memberships
    const memberships = [
      [primaryCoId, userIds.get('fixture-owner'), 'OWNER', true, true],
      [primaryCoId, userIds.get('fixture-accountant'), 'ACCOUNTANT', true, true],
      [altCoId, userIds.get('fixture-other-owner'), 'OWNER', true, true],
      [primaryCoId, userIds.get('fixture-disabled'), 'OWNER', false, true],
      // fixture-unauth intentionally has no memberships
    ];

    for (const [companyId, userId, role, active, allLocations] of memberships) {
      await client.query(
        `INSERT INTO memberships (company_id, user_id, role, active, all_locations)
         VALUES ($1, $2, $3::role_kind, $4, $5)
         ON CONFLICT (company_id, user_id, role)
         DO UPDATE SET active = EXCLUDED.active, all_locations = EXCLUDED.all_locations`,
        [companyId, userId, role, active, allLocations]
      );
    }

    await client.query('COMMIT');
    return {
      companies: ['VYAPAAR-01', 'MERIDIAN-02'],
      users: usersToSeed.map(([subject]) => subject),
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const envPath = new URL('../.env', import.meta.url);
  if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL is required to run seed.');
    process.exit(1);
  }

  const pool = createPool(databaseUrl);
  try {
    const result = await seedDatabase(pool, process.env.APP_ENV);
    console.log(
      `Seeded companies (${result.companies.join(', ')}) and ${result.users.length} fixture users.`
    );
  } catch (err) {
    console.error(`Seed failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
