import { useQuery } from '@tanstack/react-query';
import { getDashboard, getStock } from '../api.js';
import { fetchOrders } from '../opsApi.js';
import { fetchInvoices } from '../financeApi.js';
import { formatINR, formatIST } from '../utils.js';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, ChartCard, MetricCard } from '../components/ui/BentoCard.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';

export function ReportsView({ actor, token, company }) {
  const dashQuery = useQuery({
    queryKey: [actor, company, 'dashboard'],
    queryFn: ({ signal }) => getDashboard({ token, company, signal }),
    enabled: Boolean(actor && token && company),
  });

  const stockQuery = useQuery({
    queryKey: [actor, company, 'stock', '', ''],
    queryFn: ({ signal }) => getStock({ token, company, signal }),
    enabled: Boolean(actor && token && company),
  });

  const ordersQuery = useQuery({
    queryKey: [actor, company, 'ops-orders'],
    queryFn: ({ signal }) => fetchOrders({ token, company, signal }),
    enabled: Boolean(actor && token && company),
  });

  const invoicesQuery = useQuery({
    queryKey: [actor, company, 'finance-invoices'],
    queryFn: ({ signal }) => fetchInvoices({ token, company, signal }),
    enabled: Boolean(actor && token && company),
  });

  const dash = dashQuery.data;
  const stockCount = stockQuery.data?.items?.length ?? 0;
  const ordersList = Array.isArray(ordersQuery.data)
    ? ordersQuery.data
    : ordersQuery.data?.items ?? ordersQuery.data?.orders ?? [];
  const invoicesList = Array.isArray(invoicesQuery.data)
    ? invoicesQuery.data
    : invoicesQuery.data?.items ?? invoicesQuery.data?.invoices ?? [];

  function handleExportCsv() {
    if (!dash) return;
    const rows = [
      ['Company', company],
      ['Business Date', dash.meta?.date || ''],
      ['Snapshot Batch', dash.meta?.batch || ''],
      ['Sales (INR)', dash.sales ?? ''],
      ['Purchases (INR)', dash.purchases ?? ''],
      ['Outstanding (INR)', dash.outstanding ?? ''],
      ['Overdue (INR)', dash.overdue ?? ''],
      ['Unknown Due (INR)', dash.unknownDue ?? ''],
      ['Tally Stock Positions', String(stockCount)],
      ['Sales Orders Count', String(ordersList.length)],
      ['Invoices Count', String(invoicesList.length)],
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vyaparone-summary-${company}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Reports Centre"
        subtitle={
          <>
            Consolidated operational &amp; financial summary for <strong>{company}</strong>
          </>
        }
        actions={
          <Button variant="primary" disabled={!dash} onClick={handleExportCsv}>
            <Icon name="download" className="text-title-md" />
            <span>Export CSV Summary</span>
          </Button>
        }
      />

      <BentoGrid>
        <MetricCard
          variant="hero"
          colSpan="col-span-12 lg:col-span-4"
          label="Period Sales"
          value={dash ? formatINR(dash.sales) : '—'}
          subtext={dash?.meta ? `Cutoff ${formatIST(dash.meta.cutoff)}` : 'Loading…'}
          icon="trending_up"
        />
        <MetricCard
          colSpan="col-span-12 sm:col-span-6 lg:col-span-4"
          label="Period Purchases"
          value={dash ? formatINR(dash.purchases) : '—'}
          subtext={dash?.meta ? `Business date ${dash.meta.date}` : 'Loading…'}
          icon="receipt_long"
        />
        <MetricCard
          colSpan="col-span-12 sm:col-span-6 lg:col-span-4"
          label="Outstanding / Overdue"
          value={dash ? formatINR(dash.outstanding) : '—'}
          subtext={dash ? `Overdue: ${formatINR(dash.overdue)}` : 'Loading…'}
          icon="account_balance"
        />

        <ChartCard
          colSpan="col-span-12 md:col-span-6"
          title="Inventory & Order Register Counts"
          subtitle="Live counts from connected endpoints"
          icon="bar_chart"
        >
          <div className="grid grid-cols-3 gap-md">
            <div className="p-md rounded-card-sm bg-light-surface-secondary dark:bg-dark-surface-elevated">
              <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary block">
                Stock Rows
              </span>
              <span className="font-headline text-headline-md tabular-nums">{stockCount}</span>
            </div>
            <div className="p-md rounded-card-sm bg-light-surface-secondary dark:bg-dark-surface-elevated">
              <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary block">
                Sales Orders
              </span>
              <span className="font-headline text-headline-md tabular-nums">{ordersList.length}</span>
            </div>
            <div className="p-md rounded-card-sm bg-light-surface-secondary dark:bg-dark-surface-elevated">
              <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary block">
                Invoices
              </span>
              <span className="font-headline text-headline-md tabular-nums">{invoicesList.length}</span>
            </div>
          </div>
        </ChartCard>

        <ChartCard
          colSpan="col-span-12 md:col-span-6"
          title="Audit & Compliance Readiness"
          subtitle="Snapshot & TallyPrime alignment"
          icon="verified_user"
          action={<StatusBadge tone="success">Active</StatusBadge>}
        >
          <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary">
            All figures are sourced directly from the active company snapshot and operational ledger without client-side estimation.
          </p>
        </ChartCard>
      </BentoGrid>
    </div>
  );
}
