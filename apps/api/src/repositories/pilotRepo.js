// Pilot read-model repository: PostgreSQL implementation + dev/test-only memory stub.
// All monetary and quantity values are returned as exact decimal strings (never JS floats).

function repoError(code, httpStatus, message) {
  const err = new Error(message);
  err.code = code;
  err.httpStatus = httpStatus;
  return err;
}

function toIsoUtc(value) {
  const iso = value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  return iso.replace(/\.000Z$/, 'Z');
}

function toDateString(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function trimQty(value) {
  const str = String(value);
  return str.includes('.') ? str.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '') : str;
}

function compareStrings(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function createPgPilotRepo(pool) {
  return {
    async publishBatch({
      companyId,
      batchKey,
      digest,
      cutoff,
      businessDate,
      sales,
      purchases,
      stock,
      bills,
      actorRef = 'fixture-importer',
      requestId = 'unknown',
    }) {
      const client = await pool.connect();
      let pendingIssues = null;
      try {
        await client.query('BEGIN');

        // Lock company row to serialize batch publications per company
        const companyRes = await client.query(
          `SELECT id, code FROM companies WHERE id = $1 FOR UPDATE`,
          [companyId]
        );
        if (companyRes.rows.length === 0) {
          throw repoError('NOT_FOUND', 404, 'Company not found');
        }

        // Lock current snapshot pointer if it exists
        const currentRes = await client.query(
          `SELECT cs.batch_id, ib.source_cutoff
           FROM current_snapshots cs
           JOIN import_batches ib ON ib.company_id = cs.company_id AND ib.id = cs.batch_id
           WHERE cs.company_id = $1
           FOR UPDATE`,
          [companyId]
        );

        // Idempotency / replay check on (company_id, external_batch_key)
        const existingRes = await client.query(
          `SELECT id, digest, status
           FROM import_batches
           WHERE company_id = $1 AND external_batch_key = $2
           FOR UPDATE`,
          [companyId, batchKey]
        );
        if (existingRes.rows.length > 0) {
          const existing = existingRes.rows[0];
          if (existing.digest === digest && existing.status === 'published') {
            await client.query('COMMIT');
            return { status: 'published', batch: batchKey, replayed: true };
          }
          throw repoError(
            'KEY_REUSED',
            409,
            'Batch key already exists with different content or status'
          );
        }

        // Resolve mappings for godowns (yards), variants (SKUs), and parties
        const [godownRes, variantRes, partyRes] = await Promise.all([
          client.query(`SELECT id, code FROM godowns WHERE company_id = $1 AND active = TRUE`, [
            companyId,
          ]),
          client.query(`SELECT id, sku FROM variants WHERE company_id = $1 AND active = TRUE`, [
            companyId,
          ]),
          client.query(`SELECT id, code FROM parties WHERE company_id = $1 AND active = TRUE`, [
            companyId,
          ]),
        ]);

        const godownByCode = new Map(godownRes.rows.map((r) => [r.code, r.id]));
        const variantBySku = new Map(variantRes.rows.map((r) => [r.sku, r.id]));
        const partyByCode = new Map(partyRes.rows.map((r) => [r.code, r.id]));

        const issues = [];
        for (const item of stock) {
          if (!godownByCode.has(item.yard)) {
            issues.push({
              kind: 'mapping',
              externalKey: item.yard,
              field: 'stock.yard',
              code: 'UNKNOWN_MAPPING',
              safeDetail: `Unknown yard code: ${item.yard}`,
            });
          }
          if (!variantBySku.has(item.sku)) {
            issues.push({
              kind: 'mapping',
              externalKey: item.sku,
              field: 'stock.sku',
              code: 'UNKNOWN_MAPPING',
              safeDetail: `Unknown SKU: ${item.sku}`,
            });
          }
        }
        for (const bill of bills) {
          if (!partyByCode.has(bill.party)) {
            issues.push({
              kind: 'mapping',
              externalKey: bill.party,
              field: 'bills.party',
              code: 'UNKNOWN_MAPPING',
              safeDetail: `Unknown party code: ${bill.party}`,
            });
          }
        }

        if (issues.length > 0) {
          pendingIssues = issues;
          await client.query('ROLLBACK');
        } else {
          // Reject stale cutoff relative to current published snapshot
          const cutoffMs = new Date(cutoff).getTime();
          if (currentRes.rows.length > 0) {
            const currentCutoffMs = new Date(currentRes.rows[0].source_cutoff).getTime();
            if (cutoffMs < currentCutoffMs) {
              throw repoError(
                'STALE_CUTOFF',
                409,
                'Batch cutoff is older than the currently published snapshot'
              );
            }
          }

          const batchInsert = await client.query(
            `INSERT INTO import_batches (
               company_id, external_batch_key, digest, source_cutoff, business_date,
               status, connector_id, published_at
             )
             VALUES ($1, $2, $3, $4::timestamptz, $5::date, 'published', NULL, now())
             RETURNING id`,
            [companyId, batchKey, digest, cutoff, businessDate]
          );
          const batchId = batchInsert.rows[0].id;

          await client.query(
            `INSERT INTO snapshot_totals (company_id, batch_id, sales, purchases, period_start, period_end)
             VALUES ($1, $2, $3::numeric(20,2), $4::numeric(20,2), $5::date, $5::date)`,
            [companyId, batchId, sales, purchases, businessDate]
          );

          for (const item of stock) {
            await client.query(
              `INSERT INTO snapshot_stock (company_id, batch_id, godown_id, variant_id, quantity, unit, source_label)
               VALUES ($1, $2, $3, $4, $5::numeric(20,6), $6, $7)`,
              [
                companyId,
                batchId,
                godownByCode.get(item.yard),
                variantBySku.get(item.sku),
                item.quantity,
                item.unit,
                item.label,
              ]
            );
          }

          for (const bill of bills) {
            await client.query(
              `INSERT INTO snapshot_bills (company_id, batch_id, party_id, bill_key, reference, invoice_date, due_date, open_amount)
               VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8::numeric(20,2))`,
              [
                companyId,
                batchId,
                partyByCode.get(bill.party),
                bill.key,
                bill.reference,
                bill.issued,
                bill.due ?? null,
                bill.open,
              ]
            );
          }

          await client.query(
            `INSERT INTO current_snapshots (company_id, batch_id)
             VALUES ($1, $2)
             ON CONFLICT (company_id)
             DO UPDATE SET batch_id = EXCLUDED.batch_id, updated_at = now(), version = current_snapshots.version + 1`,
            [companyId, batchId]
          );

          await client.query(
            `INSERT INTO audit_events (
               company_id, actor_kind, actor_ref, action, target_type, target_id, request_id, redacted_delta
             )
             VALUES ($1, 'service', $2, 'snapshot.published', 'import_batch', $3, $4, $5::jsonb)`,
            [
              companyId,
              actorRef,
              batchId,
              requestId,
              JSON.stringify({ batch: batchKey, stockCount: stock.length, billCount: bills.length }),
            ]
          );

          await client.query('COMMIT');
          return { status: 'published', batch: batchKey, replayed: false };
        }
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }

      // Issues are persisted once with the rejected batch_id via recordRejectedBatch
      return { code: 'UNKNOWN_MAPPING', httpStatus: 422, issues: pendingIssues };
    },

    async recordRejectedBatch({
      companyId,
      batchKey,
      digest,
      cutoff,
      businessDate,
      failureCode,
      issues = [],
    }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const batchRes = await client.query(
          `INSERT INTO import_batches (
             company_id, external_batch_key, digest, source_cutoff, business_date,
             status, connector_id, failure_code
           )
           VALUES ($1, $2, $3, $4::timestamptz, $5::date, 'rejected', NULL, $6)
           ON CONFLICT (company_id, external_batch_key)
           DO UPDATE SET failure_code = EXCLUDED.failure_code, updated_at = now(), version = import_batches.version + 1
           WHERE import_batches.status <> 'published'
           RETURNING id`,
          [companyId, batchKey, digest, cutoff, businessDate, failureCode]
        );
        if (batchRes.rows.length === 0) {
          await client.query('ROLLBACK');
          return { batchId: null, status: 'published', failureCode: null };
        }
        const batchId = batchRes.rows[0].id;

        const existingIssuesRes = await client.query(
          `SELECT kind, external_key, field, code, safe_detail
           FROM import_issues
           WHERE company_id = $1 AND batch_id = $2`,
          [companyId, batchId]
        );
        const seen = new Set(
          existingIssuesRes.rows.map((r) =>
            JSON.stringify([r.kind, r.external_key ?? null, r.field ?? null, r.code, r.safe_detail])
          )
        );

        for (const issue of issues) {
          const row = [
            issue.kind ?? 'validation',
            issue.externalKey ?? null,
            issue.field ?? null,
            issue.code ?? failureCode,
            issue.safeDetail ?? failureCode,
          ];
          const key = JSON.stringify(row);
          if (seen.has(key)) continue;
          seen.add(key);
          await client.query(
            `INSERT INTO import_issues (company_id, batch_id, kind, external_key, field, code, safe_detail)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [companyId, batchId, ...row]
          );
        }

        await client.query('COMMIT');
        return { batchId, status: 'rejected', failureCode };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async getSyncStatus({ companyId }) {
      const snapRes = await pool.query(
        `SELECT
           c.code               AS company_code,
           ib.id                AS batch_id,
           ib.external_batch_key AS batch_key,
           ib.source_cutoff     AS source_cutoff,
           ib.business_date     AS business_date,
           (ib.connector_id IS NULL) AS fixture
         FROM current_snapshots cs
         JOIN companies c ON c.id = cs.company_id
         JOIN import_batches ib ON ib.company_id = cs.company_id AND ib.id = cs.batch_id
         WHERE cs.company_id = $1`,
        [companyId]
      );
      if (snapRes.rows.length === 0) return null;
      const snap = snapRes.rows[0];

      const latestAttemptRes = await pool.query(
        `SELECT status
         FROM import_batches
         WHERE company_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT 1`,
        [companyId]
      );
      const lastAttempt = latestAttemptRes.rows[0]?.status ?? 'published';

      return {
        company: snap.company_code,
        batchId: snap.batch_id,
        batch: snap.batch_key,
        cutoff: toIsoUtc(snap.source_cutoff),
        date: toDateString(snap.business_date),
        fixture: Boolean(snap.fixture),
        lastAttempt,
      };
    },

    async getDashboard({ companyId }) {
      const snapRes = await pool.query(
        `SELECT
           c.code               AS company_code,
           ib.id                AS batch_id,
           ib.external_batch_key AS batch_key,
           ib.source_cutoff     AS source_cutoff,
           ib.business_date     AS business_date,
           (ib.connector_id IS NULL) AS fixture,
           st.sales::text       AS sales,
           st.purchases::text   AS purchases
         FROM current_snapshots cs
         JOIN companies c ON c.id = cs.company_id
         JOIN import_batches ib ON ib.company_id = cs.company_id AND ib.id = cs.batch_id
         JOIN snapshot_totals st ON st.company_id = cs.company_id AND st.batch_id = cs.batch_id
         WHERE cs.company_id = $1`,
        [companyId]
      );
      if (snapRes.rows.length === 0) return null;
      const snap = snapRes.rows[0];

      const billsRes = await pool.query(
        `SELECT
           p.code                AS party,
           sb.bill_key           AS key,
           sb.reference          AS reference,
           sb.invoice_date::text AS issued,
           sb.due_date::text     AS due,
           sb.open_amount::text  AS open
         FROM snapshot_bills sb
         JOIN parties p ON p.company_id = sb.company_id AND p.id = sb.party_id
         WHERE sb.company_id = $1 AND sb.batch_id = $2
         ORDER BY sb.due_date ASC NULLS LAST, sb.bill_key ASC`,
        [companyId, snap.batch_id]
      );

      return {
        company: snap.company_code,
        batch: snap.batch_key,
        cutoff: toIsoUtc(snap.source_cutoff),
        date: toDateString(snap.business_date),
        fixture: Boolean(snap.fixture),
        sales: snap.sales,
        purchases: snap.purchases,
        bills: billsRes.rows.map((r) => ({
          party: r.party,
          key: r.key,
          reference: r.reference,
          issued: toDateString(r.issued),
          due: toDateString(r.due),
          open: r.open,
        })),
      };
    },

    async getStock({ companyId, yard, sku, allowedGodownIds = [], allLocations = false }) {
      const snapRes = await pool.query(
        `SELECT
           c.code               AS company_code,
           ib.id                AS batch_id,
           ib.external_batch_key AS batch_key,
           ib.source_cutoff     AS source_cutoff,
           ib.business_date     AS business_date,
           (ib.connector_id IS NULL) AS fixture
         FROM current_snapshots cs
         JOIN companies c ON c.id = cs.company_id
         JOIN import_batches ib ON ib.company_id = cs.company_id AND ib.id = cs.batch_id
         WHERE cs.company_id = $1`,
        [companyId]
      );
      if (snapRes.rows.length === 0) return null;
      const snap = snapRes.rows[0];

      if (!allLocations && (!allowedGodownIds || allowedGodownIds.length === 0)) {
        return {
          company: snap.company_code,
          batch: snap.batch_key,
          cutoff: toIsoUtc(snap.source_cutoff),
          date: toDateString(snap.business_date),
          fixture: Boolean(snap.fixture),
          items: [],
        };
      }

      const params = [companyId, snap.batch_id];
      const clauses = ['ss.company_id = $1', 'ss.batch_id = $2'];

      if (!allLocations) {
        params.push(allowedGodownIds);
        clauses.push(`ss.godown_id = ANY($${params.length}::uuid[])`);
      }
      if (yard) {
        params.push(yard);
        clauses.push(`g.code = $${params.length}`);
      }
      if (sku) {
        params.push(sku);
        clauses.push(`v.sku = $${params.length}`);
      }

      const stockRes = await pool.query(
        `SELECT
           g.code            AS yard,
           v.sku             AS sku,
           ss.source_label   AS label,
           ss.unit           AS unit,
           ss.quantity::text AS quantity
         FROM snapshot_stock ss
         JOIN godowns g ON g.company_id = ss.company_id AND g.id = ss.godown_id
         JOIN variants v ON v.company_id = ss.company_id AND v.id = ss.variant_id
         WHERE ${clauses.join(' AND ')}
         ORDER BY g.code ASC, v.sku ASC`,
        params
      );

      return {
        company: snap.company_code,
        batch: snap.batch_key,
        cutoff: toIsoUtc(snap.source_cutoff),
        date: toDateString(snap.business_date),
        fixture: Boolean(snap.fixture),
        items: stockRes.rows.map((r) => ({
          yard: r.yard,
          sku: r.sku,
          label: r.label,
          unit: r.unit,
          quantity: trimQty(r.quantity),
        })),
      };
    },

    async getOpenBills({ companyId, partyCode }) {
      const snapRes = await pool.query(
        `SELECT
           c.code               AS company_code,
           ib.id                AS batch_id,
           ib.external_batch_key AS batch_key,
           ib.source_cutoff     AS source_cutoff,
           ib.business_date     AS business_date,
           (ib.connector_id IS NULL) AS fixture
         FROM current_snapshots cs
         JOIN companies c ON c.id = cs.company_id
         JOIN import_batches ib ON ib.company_id = cs.company_id AND ib.id = cs.batch_id
         WHERE cs.company_id = $1`,
        [companyId]
      );
      if (snapRes.rows.length === 0) return null;
      const snap = snapRes.rows[0];

      const billsRes = await pool.query(
        `SELECT
           p.code                AS party,
           sb.bill_key           AS key,
           sb.reference          AS reference,
           sb.invoice_date::text AS issued,
           sb.due_date::text     AS due,
           sb.open_amount::text  AS open
         FROM snapshot_bills sb
         JOIN parties p ON p.company_id = sb.company_id AND p.id = sb.party_id
         WHERE sb.company_id = $1
           AND sb.batch_id = $2
           AND p.code = $3
         ORDER BY sb.due_date ASC NULLS LAST, sb.bill_key ASC`,
        [companyId, snap.batch_id, partyCode]
      );

      return {
        company: snap.company_code,
        batch: snap.batch_key,
        cutoff: toIsoUtc(snap.source_cutoff),
        date: toDateString(snap.business_date),
        fixture: Boolean(snap.fixture),
        items: billsRes.rows.map((r) => ({
          party: r.party,
          key: r.key,
          reference: r.reference,
          issued: toDateString(r.issued),
          due: toDateString(r.due),
          open: r.open,
        })),
      };
    },

    async listAttempts({ companyId, limit = 20 }) {
      const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 100);
      const batchRes = await pool.query(
        `SELECT
           id,
           external_batch_key AS batch_key,
           source_cutoff,
           business_date,
           status,
           failure_code,
           published_at,
           created_at
         FROM import_batches
         WHERE company_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT $2`,
        [companyId, safeLimit]
      );

      if (batchRes.rows.length === 0) {
        return { items: [] };
      }

      const batchIds = batchRes.rows.map((r) => r.id);
      const issuesRes = await pool.query(
        `SELECT
           batch_id,
           kind,
           external_key,
           field,
           code,
           safe_detail
         FROM import_issues
         WHERE company_id = $1
           AND batch_id = ANY($2::uuid[])
         ORDER BY id ASC`,
        [companyId, batchIds]
      );

      const issuesByBatch = new Map();
      for (const row of issuesRes.rows) {
        const list = issuesByBatch.get(row.batch_id) ?? [];
        list.push({
          kind: row.kind,
          externalKey: row.external_key ?? null,
          field: row.field ?? null,
          code: row.code,
          safeDetail: row.safe_detail,
        });
        issuesByBatch.set(row.batch_id, list);
      }

      return {
        items: batchRes.rows.map((row) => ({
          batch: row.batch_key,
          cutoff: toIsoUtc(row.source_cutoff),
          date: toDateString(row.business_date),
          status: row.status,
          failureCode: row.failure_code ?? null,
          publishedAt: row.published_at ? toIsoUtc(row.published_at) : null,
          createdAt: toIsoUtc(row.created_at),
          issues: issuesByBatch.get(row.id) ?? [],
        })),
      };
    },
  };
}

// DEV/TEST ONLY: In-memory pilot repo for offline HTTP/contract tests when PostgreSQL
// is unavailable. Does NOT demonstrate PostgreSQL concurrency or isolation guarantees.
export function createMemoryPilotRepo(options = {}) {
  const companyMap = new Map(
    (
      options.companies ?? [
        {
          id: '00000000-0000-4000-8000-000000000001',
          code: 'VYAPAAR-01',
          godowns: [{ id: '00000000-0000-4000-8000-000000000101', code: 'A' }],
          variants: [
            { id: '00000000-0000-4000-8000-000000000201', sku: 'T12' },
            { id: '00000000-0000-4000-8000-000000000202', sku: 'C50' },
          ],
          parties: [{ id: '00000000-0000-4000-8000-000000000301', code: 'D01' }],
        },
        {
          id: '00000000-0000-4000-8000-000000000002',
          code: 'MERIDIAN-02',
          godowns: [{ id: '00000000-0000-4000-8000-000000000102', code: 'Z' }],
          variants: [],
          parties: [],
        },
      ]
    ).map((c) => [c.id, c])
  );

  const batches = []; // { id, companyId, batchKey, digest, cutoff, businessDate, status, failureCode, sales, purchases, stock, bills, seq }
  const currentByCompany = new Map(); // companyId -> batch record
  const importIssues = [];
  let seq = 0;

  return {
    importIssues,

    async publishBatch({
      companyId,
      batchKey,
      digest,
      cutoff,
      businessDate,
      sales,
      purchases,
      stock,
      bills,
    }) {
      const company = companyMap.get(companyId);
      if (!company) {
        throw repoError('NOT_FOUND', 404, 'Company not found');
      }

      const existing = batches.find(
        (b) => b.companyId === companyId && b.batchKey === batchKey
      );
      if (existing) {
        if (existing.digest === digest && existing.status === 'published') {
          return { status: 'published', batch: batchKey, replayed: true };
        }
        throw repoError(
          'KEY_REUSED',
          409,
          'Batch key already exists with different content or status'
        );
      }

      const godownByCode = new Map(company.godowns.map((g) => [g.code, g.id]));
      const variantBySku = new Map(company.variants.map((v) => [v.sku, v.id]));
      const partyByCode = new Map(company.parties.map((p) => [p.code, p.id]));

      const issues = [];
      for (const item of stock) {
        if (!godownByCode.has(item.yard)) {
          issues.push({
            companyId,
            batchId: null,
            kind: 'mapping',
            externalKey: item.yard,
            field: 'stock.yard',
            code: 'UNKNOWN_MAPPING',
            safeDetail: `Unknown yard code: ${item.yard}`,
          });
        }
        if (!variantBySku.has(item.sku)) {
          issues.push({
            companyId,
            batchId: null,
            kind: 'mapping',
            externalKey: item.sku,
            field: 'stock.sku',
            code: 'UNKNOWN_MAPPING',
            safeDetail: `Unknown SKU: ${item.sku}`,
          });
        }
      }
      for (const bill of bills) {
        if (!partyByCode.has(bill.party)) {
          issues.push({
            companyId,
            batchId: null,
            kind: 'mapping',
            externalKey: bill.party,
            field: 'bills.party',
            code: 'UNKNOWN_MAPPING',
            safeDetail: `Unknown party code: ${bill.party}`,
          });
        }
      }
      if (issues.length > 0) {
        return { code: 'UNKNOWN_MAPPING', httpStatus: 422, issues };
      }

      const current = currentByCompany.get(companyId);
      if (current && new Date(cutoff).getTime() < new Date(current.cutoff).getTime()) {
        throw repoError(
          'STALE_CUTOFF',
          409,
          'Batch cutoff is older than the currently published snapshot'
        );
      }

      const nowIso = toIsoUtc(new Date());
      const record = {
        id: `mem-batch-${++seq}`,
        seq,
        companyId,
        companyCode: company.code,
        batchKey,
        digest,
        cutoff: toIsoUtc(cutoff),
        businessDate: toDateString(businessDate),
        status: 'published',
        failureCode: null,
        publishedAt: nowIso,
        createdAt: nowIso,
        fixture: true,
        sales: String(sales),
        purchases: String(purchases),
        stock: stock.map((item) => ({
          godownId: godownByCode.get(item.yard),
          yard: item.yard,
          sku: item.sku,
          label: item.label,
          unit: item.unit,
          quantity: trimQty(item.quantity),
        })),
        bills: bills.map((bill) => ({
          party: bill.party,
          key: bill.key,
          reference: bill.reference,
          issued: toDateString(bill.issued),
          due: toDateString(bill.due),
          open: String(bill.open),
        })),
      };

      batches.push(record);
      currentByCompany.set(companyId, record);
      return { status: 'published', batch: batchKey, replayed: false };
    },

    async recordRejectedBatch({
      companyId,
      batchKey,
      digest,
      cutoff,
      businessDate,
      failureCode,
      issues = [],
    }) {
      const existing = batches.find(
        (b) => b.companyId === companyId && b.batchKey === batchKey
      );
      if (existing) {
        if (existing.status === 'published') {
          return { batchId: existing.id, status: 'published', failureCode: null };
        }
        existing.failureCode = failureCode;
        existing.seq = ++seq;
        for (const issue of issues) {
          importIssues.push({ ...issue, companyId, batchId: existing.id });
        }
        return { batchId: existing.id, status: 'rejected', failureCode };
      }

      const nowIso = toIsoUtc(new Date());
      const record = {
        id: `mem-batch-${++seq}`,
        seq,
        companyId,
        batchKey,
        digest,
        cutoff: toIsoUtc(cutoff),
        businessDate: toDateString(businessDate),
        status: 'rejected',
        failureCode,
        publishedAt: null,
        createdAt: nowIso,
        fixture: true,
      };
      batches.push(record);
      for (const issue of issues) {
        importIssues.push({ ...issue, companyId, batchId: record.id });
      }
      return { batchId: record.id, status: 'rejected', failureCode };
    },

    async getSyncStatus({ companyId }) {
      const current = currentByCompany.get(companyId);
      if (!current) return null;

      let lastAttempt = current.status;
      let latestSeq = -1;
      for (const b of batches) {
        if (b.companyId === companyId && b.seq > latestSeq) {
          latestSeq = b.seq;
          lastAttempt = b.status;
        }
      }

      return {
        company: current.companyCode,
        batchId: current.id,
        batch: current.batchKey,
        cutoff: current.cutoff,
        date: current.businessDate,
        fixture: current.fixture,
        lastAttempt,
      };
    },

    async getDashboard({ companyId }) {
      const current = currentByCompany.get(companyId);
      if (!current) return null;

      return {
        company: current.companyCode,
        batch: current.batchKey,
        cutoff: current.cutoff,
        date: current.businessDate,
        fixture: current.fixture,
        sales: current.sales,
        purchases: current.purchases,
        bills: current.bills.map((b) => ({ ...b })),
      };
    },

    async getStock({ companyId, yard, sku, allowedGodownIds = [], allLocations = false }) {
      const current = currentByCompany.get(companyId);
      if (!current) return null;

      if (!allLocations && (!allowedGodownIds || allowedGodownIds.length === 0)) {
        return {
          company: current.companyCode,
          batch: current.batchKey,
          cutoff: current.cutoff,
          date: current.businessDate,
          fixture: current.fixture,
          items: [],
        };
      }

      const allowedSet = new Set(allowedGodownIds);
      const items = current.stock
        .filter((item) => {
          if (!allLocations && !allowedSet.has(item.godownId)) return false;
          if (yard && item.yard !== yard) return false;
          if (sku && item.sku !== sku) return false;
          return true;
        })
        .sort((a, b) => compareStrings(a.yard, b.yard) || compareStrings(a.sku, b.sku))
        .map(({ yard: y, sku: s, label, unit, quantity }) => ({
          yard: y,
          sku: s,
          label,
          unit,
          quantity,
        }));

      return {
        company: current.companyCode,
        batch: current.batchKey,
        cutoff: current.cutoff,
        date: current.businessDate,
        fixture: current.fixture,
        items,
      };
    },

    async getOpenBills({ companyId, partyCode }) {
      const current = currentByCompany.get(companyId);
      if (!current) return null;

      const items = current.bills
        .filter((b) => b.party === partyCode)
        .sort((a, b) => {
          if (a.due === null && b.due !== null) return 1;
          if (a.due !== null && b.due === null) return -1;
          if (a.due !== null && b.due !== null) {
            const cmp = compareStrings(a.due, b.due);
            if (cmp !== 0) return cmp;
          }
          return compareStrings(a.key, b.key);
        })
        .map((b) => ({ ...b }));

      return {
        company: current.companyCode,
        batch: current.batchKey,
        cutoff: current.cutoff,
        date: current.businessDate,
        fixture: current.fixture,
        items,
      };
    },

    async listAttempts({ companyId, limit = 20 }) {
      const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 100);
      const selected = batches
        .filter((b) => b.companyId === companyId)
        .sort((a, b) => b.seq - a.seq)
        .slice(0, safeLimit);

      return {
        items: selected.map((b) => ({
          batch: b.batchKey,
          cutoff: b.cutoff,
          date: b.businessDate,
          status: b.status,
          failureCode: b.failureCode ?? null,
          publishedAt: b.publishedAt ?? null,
          createdAt: b.createdAt ?? b.cutoff,
          issues: importIssues
            .filter((i) => i.companyId === companyId && i.batchId === b.id)
            .map((i) => ({
              kind: i.kind ?? 'validation',
              externalKey: i.externalKey ?? null,
              field: i.field ?? null,
              code: i.code,
              safeDetail: i.safeDetail,
            })),
        })),
      };
    },
  };
}
