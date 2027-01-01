import { useQuery } from '@tanstack/react-query';
import { getDashboard } from '../api.js';
import { formatINR, formatIST } from '../utils.js';
import { renderApiFailure } from '../components/StatePanel.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, ChartCard, MetricCard } from '../components/ui/BentoCard.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { SkeletonLoader } from '../components/ui/FeedbackStates.jsx';

function toNum(val) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function OverviewView({ actor, token, company, onNavigate }) {
  const query = useQuery({
    queryKey: [actor, company, 'dashboard'],
    queryFn: ({ signal }) => getDashboard({ token, company, signal }),
    enabled: Boolean(actor && token && company),
  });

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-lg">
        <PageHeader title="Business Overview" subtitle={`Fetching snapshot for ${company}…`} />
        <SkeletonLoader rows={5} />
      </div>
    );
  }

  if (query.isError) {
    return renderApiFailure(query.error, {
      fallbackTitle: 'Could not load overview',
      onRetry: () => query.refetch(),
    });
  }

  const data = query.data;
  const { meta } = data;

  const salesNum = toNum(data.sales);
  const purchasesNum = toNum(data.purchases);
  const maxFlow = Math.max(salesNum, purchasesNum, 1);
  const salesPct = Math.round((salesNum / maxFlow) * 100);
  const purchasesPct = Math.round((purchasesNum / maxFlow) * 100);

  const outstandingNum = toNum(data.outstanding);
  const overdueNum = toNum(data.overdue);
  const unknownNum = toNum(data.unknownDue);
  const currentNum = Math.max(0, outstandingNum - overdueNum - unknownNum);
  const denom = Math.max(outstandingNum, 1);
  const currentPct = Math.round((currentNum / denom) * 100);
  const overduePct = Math.round((overdueNum / denom) * 100);
  const unknownPct = Math.max(0, 100 - currentPct - overduePct);

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Business Overview"
        subtitle={
          <>
            Snapshot <strong className="font-mono">{meta.batch}</strong> · Source cutoff{' '}
            <span className="tabular-nums">{formatIST(meta.cutoff)}</span>
          </>
        }
        badge={
          <div className="flex items-center gap-xs">
            {query.isFetching && <StatusBadge tone="primary">Refreshing…</StatusBadge>}
            {meta.stale && <StatusBadge tone="warning" icon="schedule">Stale snapshot</StatusBadge>}
          </div>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => query.refetch()}>
              <Icon name="refresh" className="text-title-md" />
              <span>Refresh</span>
            </Button>
            <Button variant="primary" onClick={() => onNavigate('orders')}>
              <Icon name="add" className="text-title-md" />
              <span>Create Sales Order</span>
            </Button>
          </>
        }
      />

      <BentoGrid>
        {/* Hero Dark Emerald Card (7 cols) */}
        <article className="col-span-12 lg:col-span-7 bg-primary-emerald text-light-on-primary rounded-card p-xl shadow-sm flex flex-col justify-between gap-lg">
          <div className="flex flex-wrap items-start justify-between gap-base">
            <div className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-soft-mint">
                Sales (Business Date {meta.date})
              </span>
              <p className="font-display text-display-md-mobile lg:text-display-lg tabular-nums whitespace-nowrap text-white">
                {formatINR(data.sales)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-xs">
              <span className="inline-flex items-center gap-xs px-md py-xs rounded-full bg-dark-emerald text-accent-lime font-label text-label-sm whitespace-nowrap">
                <Icon name="verified" className="text-label-md" />
                <span>TallyPrime Snapshot</span>
              </span>
              <div className="flex items-center gap-md font-label text-label-sm text-soft-mint">
                <span className="inline-flex items-center gap-xs">
                  <span className="w-2 h-2 rounded-full bg-accent-lime" />
                  Sales
                </span>
                <span className="inline-flex items-center gap-xs">
                  <span className="w-2 h-2 rounded-full bg-soft-mint" />
                  Purchases
                </span>
              </div>
            </div>
          </div>

          {/* Proportional Sales vs Purchases Bar Comparison */}
          <div className="flex flex-col gap-md bg-dark-emerald/50 rounded-card-sm p-base border border-white/10">
            <div className="flex flex-col gap-xs">
              <div className="flex items-center justify-between font-label text-label-sm text-soft-mint">
                <span>Period Sales</span>
                <span className="tabular-nums text-accent-lime font-semibold">{formatINR(data.sales)}</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-dark-emerald overflow-hidden">
                <div className="h-full rounded-full bg-accent-lime transition-all" style={{ width: `${salesPct}%` }} />
              </div>
            </div>

            <div className="flex flex-col gap-xs">
              <div className="flex items-center justify-between font-label text-label-sm text-soft-mint">
                <span>Period Purchases</span>
                <span className="tabular-nums text-white font-semibold">{formatINR(data.purchases)}</span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-dark-emerald overflow-hidden">
                <div className="h-full rounded-full bg-soft-mint transition-all" style={{ width: `${purchasesPct}%` }} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-base pt-base border-t border-white/15">
            <div>
              <span className="font-label text-label-sm text-soft-mint block">Purchases</span>
              <span className="font-headline text-headline-md tabular-nums whitespace-nowrap text-white">
                {formatINR(data.purchases)}
              </span>
            </div>
            <div>
              <span className="font-label text-label-sm text-soft-mint block">Unknown Due</span>
              <span className="font-headline text-headline-md tabular-nums whitespace-nowrap text-accent-lime">
                {formatINR(data.unknownDue)}
              </span>
            </div>
            <div>
              <span className="font-label text-label-sm text-soft-mint block">Snapshot Batch</span>
              <span className="font-mono text-title-md whitespace-nowrap text-white">
                {meta.batch}
              </span>
            </div>
          </div>
        </article>

        {/* Right Bento Stack (5 cols) */}
        <div className="col-span-12 lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-lg">
          <MetricCard
            colSpan="col-span-1 sm:col-span-2"
            label="Outstanding Receivables"
            value={formatINR(data.outstanding)}
            subtext="Total open balance across all bills"
            badge={
              <StatusBadge tone="error" icon="warning">
                {formatINR(data.overdue)} Overdue
              </StatusBadge>
            }
          >
            <div className="flex flex-col gap-xs">
              <div className="w-full h-2 rounded-full overflow-hidden flex bg-light-surface-secondary dark:bg-dark-surface-elevated">
                <div className="bg-success h-full" style={{ width: `${currentPct}%` }} />
                <div className="bg-danger h-full" style={{ width: `${overduePct}%` }} />
                <div className="bg-warning h-full" style={{ width: `${unknownPct}%` }} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-xs font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
                <span>Current: {currentPct}%</span>
                <span>Overdue: {overduePct}%</span>
                <span>Unknown: {unknownPct}%</span>
              </div>
            </div>
          </MetricCard>

          <MetricCard
            colSpan="col-span-1"
            label="Overdue Receivables"
            value={formatINR(data.overdue)}
            subtext="Subset of outstanding"
            icon="priority_high"
            footer={
              <button
                type="button"
                onClick={() => onNavigate('parties', { party: 'D01', aging: '1-30' })}
                className="font-label text-label-sm text-light-primary dark:text-accent-lime hover:underline cursor-pointer"
              >
                Review overdue bills →
              </button>
            }
          />

          <MetricCard
            colSpan="col-span-1"
            label="Unknown Due Date"
            value={formatINR(data.unknownDue)}
            subtext="Excluded from overdue"
            icon="help_outline"
            footer={
              <button
                type="button"
                onClick={() => onNavigate('parties', { party: 'D01', aging: 'unknown' })}
                className="font-label text-label-sm text-light-primary dark:text-accent-lime hover:underline cursor-pointer"
              >
                Inspect bills →
              </button>
            }
          />
        </div>

        {/* Bottom Operational Quick-Access Bento Row */}
        <ChartCard
          colSpan="col-span-12 lg:col-span-6"
          title="Receivables Accounting Rule"
          subtitle="How VyaparOne classifies open bills"
          icon="info"
        >
          <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary">
            <strong>Overdue</strong> is strictly a subset of <strong>Outstanding</strong> and is never added on top of it. Bills without a due date are included in Outstanding under <strong>Unknown due date</strong> and excluded from Overdue.
          </p>
          <div className="flex flex-wrap gap-sm pt-sm">
            <Button size="sm" variant="subtle" onClick={() => onNavigate('parties', { party: 'D01' })}>
              <Icon name="groups" className="text-label-lg" />
              <span>View Party Bills</span>
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onNavigate('accounting')}>
              <Icon name="account_balance" className="text-label-lg" />
              <span>Accounting Desk</span>
            </Button>
          </div>
        </ChartCard>

        <ChartCard
          colSpan="col-span-12 lg:col-span-6"
          title="Workspace Quick Actions"
          subtitle={`Jump to core modules for ${company}`}
          icon="bolt"
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-sm">
            <Button variant="secondary" onClick={() => onNavigate('stock')} className="justify-start">
              <Icon name="inventory_2" className="text-title-md text-primary-emerald dark:text-accent-lime" />
              <span>Stock</span>
            </Button>
            <Button variant="secondary" onClick={() => onNavigate('inventory')} className="justify-start">
              <Icon name="warehouse" className="text-title-md text-primary-emerald dark:text-accent-lime" />
              <span>Inventory</span>
            </Button>
            <Button variant="secondary" onClick={() => onNavigate('orders')} className="justify-start">
              <Icon name="shopping_bag" className="text-title-md text-primary-emerald dark:text-accent-lime" />
              <span>Orders</span>
            </Button>
            <Button variant="secondary" onClick={() => onNavigate('sync')} className="justify-start">
              <Icon name="sync" className="text-title-md text-primary-emerald dark:text-accent-lime" />
              <span>Sync</span>
            </Button>
          </div>
        </ChartCard>
      </BentoGrid>
    </div>
  );
}
