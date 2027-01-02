import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchDispatches } from '../financeApi.js';
import { formatIST } from '../utils.js';
import { renderApiFailure } from '../components/StatePanel.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, MetricCard } from '../components/ui/BentoCard.jsx';
import { FilterBar, SelectInput } from '../components/ui/FormControls.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { EmptyState, SkeletonLoader } from '../components/ui/FeedbackStates.jsx';

function dispatchTone(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'verified' || s === 'confirmed' || s === 'delivered' || s === 'dispatched') return 'success';
  if (s === 'disputed' || s === 'cancelled') return 'danger';
  return 'warning';
}

export function DispatchView({ actor, token, company }) {
  const [statusFilter, setStatusFilter] = useState('');

  const query = useQuery({
    queryKey: [actor, company, 'dispatches-view', statusFilter],
    queryFn: ({ signal }) => fetchDispatches({ token, company, status: statusFilter, signal }),
    enabled: Boolean(actor && token && company),
  });

  const raw = query.data;
  const dispatches = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.items)
      ? raw.items
      : Array.isArray(raw?.dispatches)
        ? raw.dispatches
        : [];

  const stats = useMemo(() => {
    let totalNetKg = 0;
    let verifiedCount = 0;
    for (const d of dispatches) {
      totalNetKg += Number(d.netKg ?? d.netWeightKg ?? 0) || 0;
      const s = String(d.status ?? d.state ?? '').toLowerCase();
      if (s === 'verified' || s === 'confirmed' || s === 'delivered' || s === 'dispatched') {
        verifiedCount += 1;
      }
    }
    return {
      totalNetMt: (totalNetKg / 1000).toFixed(2),
      verifiedCount,
    };
  }, [dispatches]);

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Dispatch & Weighbridge Register"
        subtitle={
          <>
            Yard loading, weighbridge net weights, and delivery verification · <strong>{company}</strong>
          </>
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
            label="Total Dispatches"
            value={`${dispatches.length} Loads`}
            subtext={`${stats.verifiedCount} verified / delivered`}
            icon="local_shipping"
          />
          <MetricCard
            colSpan="col-span-12 sm:col-span-6 lg:col-span-4"
            label="Net Dispatched Weight"
            value={`${stats.totalNetMt} MT`}
            subtext="Aggregated from weighbridge net kg"
            icon="scale"
          />
          <MetricCard
            colSpan="col-span-12 sm:col-span-6 lg:col-span-4"
            label="Verified Loads"
            value={String(stats.verifiedCount)}
            subtext="Ready for invoice matching"
            icon="verified"
          />
        </BentoGrid>
      )}

      <FilterBar>
        <SelectInput
          label="Dispatch Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-w-[200px]"
          options={[
            { value: '', label: 'All statuses' },
            { value: 'verified', label: 'Verified' },
            { value: 'dispatched', label: 'Dispatched' },
            { value: 'delivered', label: 'Delivered' },
            { value: 'partially_delivered', label: 'Partially Delivered' },
            { value: 'disputed', label: 'Disputed' },
          ]}
        />
      </FilterBar>

      {query.isPending ? (
        <SkeletonLoader rows={5} />
      ) : query.isError ? (
        renderApiFailure(query.error, {
          fallbackTitle: 'Could not load dispatches',
          onRetry: () => query.refetch(),
        })
      ) : (
        <DataTable
          columns={[
            {
              key: 'number',
              label: 'Dispatch #',
              render: (d) => <strong className="font-mono text-mono-sm">{d.number ?? d.dispatchNo ?? d.id ?? d.dispatchId}</strong>,
            },
            { key: 'vehicle', label: 'Vehicle', render: (d) => d.vehicleNo ?? d.vehicle ?? '—' },
            { key: 'party', label: 'Party', render: (d) => d.party ?? d.partyCode ?? '—' },
            { key: 'netKg', label: 'Net (kg)', align: 'right', render: (d) => d.netKg ?? d.netWeightKg ?? '—' },
            {
              key: 'status',
              label: 'Status',
              render: (d) => (
                <StatusBadge tone={dispatchTone(d.status ?? d.state)}>
                  {d.status ?? d.state ?? 'pending'}
                </StatusBadge>
              ),
            },
            {
              key: 'recorded',
              label: 'Recorded (IST)',
              render: (d) => formatIST(d.recordedAt ?? d.createdAt ?? d.dispatchedAt),
            },
          ]}
          rows={dispatches}
          rowKey={(d) => d.id ?? d.dispatchId ?? d.number}
          emptyState={
            <EmptyState
              icon="local_shipping"
              title="No dispatches found"
              message="Yard dispatches will appear here once recorded."
            />
          }
        />
      )}
    </div>
  );
}
