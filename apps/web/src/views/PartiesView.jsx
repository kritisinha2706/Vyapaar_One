import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getOpenBills } from '../api.js';
import {
  AGING_CHIPS,
  classifyAgingBucket,
  formatINR,
  formatIST,
  sortBills,
} from '../utils.js';
import { renderApiFailure } from '../components/StatePanel.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, MetricCard } from '../components/ui/BentoCard.jsx';
import { FilterBar, FormField } from '../components/ui/FormControls.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { EmptyState, SkeletonLoader } from '../components/ui/FeedbackStates.jsx';

export function PartiesView({ actor, token, company, params, onUpdateParams }) {
  const party = params.party || 'D01';
  const agingFilter = params.aging || 'all';

  const [partyInput, setPartyInput] = useState(party);

  useEffect(() => {
    setPartyInput(party);
  }, [party]);

  const query = useQuery({
    queryKey: [actor, company, 'open-bills', party],
    queryFn: ({ signal }) => getOpenBills({ token, company, party, signal }),
    enabled: Boolean(actor && token && company && party),
  });

  function handleSubmit(e) {
    e.preventDefault();
    const nextParty = partyInput.trim() || 'D01';
    onUpdateParams({ party: nextParty, aging: agingFilter === 'all' ? '' : agingFilter });
  }

  function selectAging(chipId) {
    onUpdateParams({ party, aging: chipId === 'all' ? '' : chipId });
  }

  const businessDate = query.data?.meta?.date;
  const sortedBills = query.data ? sortBills(query.data.items) : [];
  const enriched = useMemo(
    () =>
      sortedBills.map((bill) => ({
        ...bill,
        aging: classifyAgingBucket(bill.due, businessDate),
      })),
    [sortedBills, businessDate]
  );

  const visibleBills =
    agingFilter === 'all'
      ? enriched
      : enriched.filter((bill) => bill.aging.bucket === agingFilter);

  const summary = useMemo(() => {
    let total = 0;
    let overdue = 0;
    let unknown = 0;
    for (const b of enriched) {
      const amt = Number(b.open) || 0;
      total += amt;
      if (b.aging.bucket === '1-30' || b.aging.bucket === '31-60' || b.aging.bucket === '61+') {
        overdue += amt;
      } else if (b.aging.bucket === 'unknown') {
        unknown += amt;
      }
    }
    return {
      total: total.toFixed(2),
      overdue: overdue.toFixed(2),
      unknown: unknown.toFixed(2),
    };
  }, [enriched]);

  const columns = [
    {
      key: 'reference',
      label: 'Reference',
      render: (bill) => (
        <strong className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
          {bill.reference}
        </strong>
      ),
    },
    {
      key: 'issued',
      label: 'Issued',
      render: (bill) => <span className="tabular-nums">{bill.issued}</span>,
    },
    {
      key: 'due',
      label: 'Due date',
      render: (bill) => <span className="tabular-nums">{bill.due ?? '—'}</span>,
    },
    {
      key: 'status',
      label: 'Aging Status',
      render: (bill) => (
        <StatusBadge tone={bill.aging.tone === 'error' ? 'danger' : bill.aging.tone}>
          {bill.aging.label}
        </StatusBadge>
      ),
    },
    {
      key: 'open',
      label: 'Open balance',
      align: 'right',
      render: (bill) => <strong className="tabular-nums font-headline text-title-md">{formatINR(bill.open)}</strong>,
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title={`Parties · ${party}`}
        subtitle={
          query.data?.meta ? (
            <>
              Open bills aged against <strong>{query.data.meta.date}</strong> · Cutoff{' '}
              <span className="tabular-nums">{formatIST(query.data.meta.cutoff)}</span>
            </>
          ) : (
            'Sorted oldest due date first; Due today is labeled separately from Overdue.'
          )
        }
        badge={query.isFetching && !query.isPending ? <StatusBadge tone="primary">Refreshing…</StatusBadge> : null}
        actions={
          <Button variant="secondary" onClick={() => query.refetch()}>
            <Icon name="refresh" className="text-title-md" />
            <span>Refresh</span>
          </Button>
        }
      />

      {!query.isPending && !query.isError && (
        <BentoGrid>
          <MetricCard
            variant="hero"
            colSpan="col-span-12 lg:col-span-4"
            label={`Open Balance (${party})`}
            value={formatINR(summary.total)}
            subtext={`${enriched.length} open bill(s)`}
            icon="receipt_long"
          />
          <MetricCard
            colSpan="col-span-12 sm:col-span-6 lg:col-span-4"
            label="Overdue Bills"
            value={formatINR(summary.overdue)}
            subtext="1–30d, 31–60d, and 61+d buckets"
            icon="warning"
          />
          <MetricCard
            colSpan="col-span-12 sm:col-span-6 lg:col-span-4"
            label="Unknown Due Date"
            value={formatINR(summary.unknown)}
            subtext="Included in total, excluded from overdue"
            icon="help_outline"
          />
        </BentoGrid>
      )}

      <FilterBar onSubmit={handleSubmit}>
        <FormField
          label="Party code"
          className="flex-1 min-w-[200px] max-w-xs"
          icon="groups"
          inputProps={{
            type: 'text',
            value: partyInput,
            placeholder: 'D01',
            onChange: (e) => setPartyInput(e.target.value),
          }}
        />
        <Button type="submit" variant="primary">
          <Icon name="search" className="text-title-md" />
          <span>Load open bills</span>
        </Button>
      </FilterBar>

      <div className="flex flex-wrap gap-xs" role="group" aria-label="Aging filter">
        {AGING_CHIPS.map((chip) => {
          const active = agingFilter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => selectAging(chip.id)}
              className={`px-md py-xs rounded-full font-label text-label-sm border transition-colors cursor-pointer ${
                active
                  ? 'bg-primary-emerald text-white border-primary-emerald dark:bg-accent-lime dark:text-on-accent-lime dark:border-accent-lime shadow-sm'
                  : 'bg-light-surface dark:bg-dark-surface text-light-text-secondary dark:text-dark-text-secondary border-light-border dark:border-dark-border hover:bg-light-surface-secondary dark:hover:bg-dark-surface-elevated'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {query.isPending ? (
        <SkeletonLoader rows={5} />
      ) : query.isError ? (
        renderApiFailure(query.error, {
          fallbackTitle: 'Could not load bills',
          onRetry: () => query.refetch(),
        })
      ) : (
        <DataTable
          columns={columns}
          rows={visibleBills}
          rowKey={(bill) => bill.key}
          emptyState={
            <EmptyState
              icon="receipt_long"
              title="No open bills"
              message={
                agingFilter === 'all'
                  ? `Party ${party} has no open bills in this snapshot.`
                  : `No open bills match the "${AGING_CHIPS.find((c) => c.id === agingFilter)?.label ?? agingFilter}" bucket.`
              }
              action={
                agingFilter !== 'all' && (
                  <Button variant="secondary" size="sm" onClick={() => selectAging('all')}>
                    Show all bills
                  </Button>
                )
              }
            />
          }
        />
      )}
    </div>
  );
}
