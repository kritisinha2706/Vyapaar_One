// Identity repository: PostgreSQL implementation + dev/test-only memory stub.

export function createPgIdentityRepo(pool) {
  return {
    async resolveMembership({ authSubject, companyCode }) {
      if (!authSubject || !companyCode) return null;

      const result = await pool.query(
        `SELECT
           u.id            AS user_id,
           u.auth_subject  AS auth_subject,
           u.display_name  AS user_display_name,
           u.disabled_at   AS user_disabled_at,
           c.id            AS company_id,
           c.code          AS company_code,
           c.display_name  AS company_display_name,
           c.time_zone     AS company_time_zone,
           c.currency      AS company_currency,
           c.active        AS company_active,
           m.id            AS membership_id,
           m.role          AS membership_role,
           m.active        AS membership_active,
           m.all_locations AS membership_all_locations
         FROM memberships m
         JOIN users u ON u.id = m.user_id
         JOIN companies c ON c.id = m.company_id
         WHERE u.auth_subject = $1
           AND c.code = $2
           AND u.disabled_at IS NULL
           AND c.active = TRUE
           AND m.active = TRUE
         ORDER BY m.created_at ASC
         LIMIT 1`,
        [authSubject, companyCode]
      );

      if (result.rows.length === 0) return null;
      const row = result.rows[0];

      const godownRes = await pool.query(
        `SELECT mg.godown_id
         FROM membership_godowns mg
         WHERE mg.company_id = $1 AND mg.membership_id = $2`,
        [row.company_id, row.membership_id]
      );

      return {
        user: {
          id: row.user_id,
          authSubject: row.auth_subject,
          displayName: row.user_display_name,
          disabledAt: row.user_disabled_at,
        },
        company: {
          id: row.company_id,
          code: row.company_code,
          displayName: row.company_display_name,
          timeZone: row.company_time_zone,
          currency: row.company_currency,
          active: row.company_active,
        },
        membership: {
          id: row.membership_id,
          companyId: row.company_id,
          userId: row.user_id,
          role: row.membership_role,
          active: row.membership_active,
          allLocations: row.membership_all_locations,
        },
        godownIds: godownRes.rows.map((g) => g.godown_id),
      };
    },

    async listCompanyContext({ companyCode }) {
      if (!companyCode) return null;

      const compRes = await pool.query(
        `SELECT id, code, display_name, time_zone, currency, active
         FROM companies
         WHERE code = $1`,
        [companyCode]
      );
      if (compRes.rows.length === 0) return null;
      const comp = compRes.rows[0];

      const [godownsRes, variantsRes, partiesRes] = await Promise.all([
        pool.query(
          `SELECT id, branch_id, code, name, active
           FROM godowns
           WHERE company_id = $1
           ORDER BY code ASC`,
          [comp.id]
        ),
        pool.query(
          `SELECT id, sku, brand, category, base_unit, active
           FROM variants
           WHERE company_id = $1
           ORDER BY sku ASC`,
          [comp.id]
        ),
        pool.query(
          `SELECT id, code, legal_name, kind, active
           FROM parties
           WHERE company_id = $1
           ORDER BY code ASC`,
          [comp.id]
        ),
      ]);

      return {
        company: {
          id: comp.id,
          code: comp.code,
          displayName: comp.display_name,
          timeZone: comp.time_zone,
          currency: comp.currency,
          active: comp.active,
        },
        godowns: godownsRes.rows.map((g) => ({
          id: g.id,
          branchId: g.branch_id,
          code: g.code,
          name: g.name,
          active: g.active,
        })),
        variants: variantsRes.rows.map((v) => ({
          id: v.id,
          sku: v.sku,
          brand: v.brand,
          category: v.category,
          baseUnit: v.base_unit,
          active: v.active,
        })),
        parties: partiesRes.rows.map((p) => ({
          id: p.id,
          code: p.code,
          legalName: p.legal_name,
          kind: p.kind,
          active: p.active,
        })),
      };
    },
  };
}

// DEV/TEST ONLY: In-memory fixture identity repo matching prisma/seed.js.
// Does NOT demonstrate PostgreSQL concurrency or isolation guarantees.
export function createMemoryIdentityRepo() {
  const companies = [
    {
      id: '00000000-0000-4000-8000-000000000001',
      code: 'VYAPAAR-01',
      displayName: 'VyapaarOne',
      timeZone: 'Asia/Kolkata',
      currency: 'INR',
      active: true,
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      code: 'MERIDIAN-02',
      displayName: 'Meridian Retail',
      timeZone: 'Asia/Kolkata',
      currency: 'INR',
      active: true,
    },
  ];

  const godowns = [
    {
      id: '00000000-0000-4000-8000-000000000101',
      companyId: companies[0].id,
      branchId: '00000000-0000-4000-8000-000000000011',
      code: 'A',
      name: 'Yard A',
      active: true,
    },
    {
      id: '00000000-0000-4000-8000-000000000102',
      companyId: companies[1].id,
      branchId: '00000000-0000-4000-8000-000000000012',
      code: 'Z',
      name: 'Yard Z',
      active: true,
    },
  ];

  const variants = [
    {
      id: '00000000-0000-4000-8000-000000000201',
      companyId: companies[0].id,
      sku: 'T12',
      brand: 'VyapaarOne Core',
      category: 'TMT',
      baseUnit: 'kg',
      active: true,
    },
    {
      id: '00000000-0000-4000-8000-000000000202',
      companyId: companies[0].id,
      sku: 'C50',
      brand: 'VyapaarOne Supply',
      category: 'Cement',
      baseUnit: 'bag',
      active: true,
    },
  ];

  const parties = [
    {
      id: '00000000-0000-4000-8000-000000000301',
      companyId: companies[0].id,
      code: 'D01',
      legalName: 'Apex Traders',
      kind: 'customer',
      active: true,
    },
  ];

  const users = [
    {
      id: '00000000-0000-4000-8000-000000000401',
      authSubject: 'fixture-owner',
      displayName: 'Fixture Owner',
      disabledAt: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000402',
      authSubject: 'fixture-accountant',
      displayName: 'Fixture Accountant',
      disabledAt: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000403',
      authSubject: 'fixture-other-owner',
      displayName: 'Fixture Other Owner',
      disabledAt: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000404',
      authSubject: 'fixture-disabled',
      displayName: 'Fixture Disabled Owner',
      disabledAt: null,
    },
    {
      id: '00000000-0000-4000-8000-000000000405',
      authSubject: 'fixture-unauth',
      displayName: 'Fixture Unassigned User',
      disabledAt: null,
    },
  ];

  const memberships = [
    {
      id: '00000000-0000-4000-8000-000000000501',
      companyId: companies[0].id,
      userId: users[0].id,
      role: 'OWNER',
      active: true,
      allLocations: true,
    },
    {
      id: '00000000-0000-4000-8000-000000000502',
      companyId: companies[0].id,
      userId: users[1].id,
      role: 'ACCOUNTANT',
      active: true,
      allLocations: true,
    },
    {
      id: '00000000-0000-4000-8000-000000000503',
      companyId: companies[1].id,
      userId: users[2].id,
      role: 'OWNER',
      active: true,
      allLocations: true,
    },
    {
      id: '00000000-0000-4000-8000-000000000504',
      companyId: companies[0].id,
      userId: users[3].id,
      role: 'OWNER',
      active: false,
      allLocations: true,
    },
    // fixture-unauth intentionally has no memberships
  ];

  const membershipGodowns = [];

  return {
    async resolveMembership({ authSubject, companyCode }) {
      const user = users.find((u) => u.authSubject === authSubject && !u.disabledAt);
      if (!user) return null;
      const company = companies.find((c) => c.code === companyCode && c.active);
      if (!company) return null;
      const membership = memberships.find(
        (m) => m.companyId === company.id && m.userId === user.id && m.active
      );
      if (!membership) return null;

      const godownIds = membershipGodowns
        .filter((mg) => mg.companyId === company.id && mg.membershipId === membership.id)
        .map((mg) => mg.godownId);

      return {
        user: { ...user },
        company: { ...company },
        membership: { ...membership },
        godownIds,
      };
    },

    async listCompanyContext({ companyCode }) {
      const company = companies.find((c) => c.code === companyCode);
      if (!company) return null;
      return {
        company: { ...company },
        godowns: godowns.filter((g) => g.companyId === company.id).map((g) => ({ ...g })),
        variants: variants.filter((v) => v.companyId === company.id).map((v) => ({ ...v })),
        parties: parties.filter((p) => p.companyId === company.id).map((p) => ({ ...p })),
      };
    },
  };
}
