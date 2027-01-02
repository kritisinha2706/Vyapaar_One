import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getStock } from '../api.js';
import { sortStock, formatIST } from '../utils.js';
import { renderApiFailure } from '../components/StatePanel.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, MetricCard } from '../components/ui/BentoCard.jsx';
import { FilterBar, FormField } from '../components/ui/FormControls.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { Drawer } from '../components/ui/Overlays.jsx';
import { EmptyState, SkeletonLoader } from '../components/ui/FeedbackStates.jsx';

export function StockView({ actor, token, company, params, onUpdateParams }) {
  const yardFilter = params.yard ?? '';
  const skuFilter = params.sku ?? '';

  const [yardInput, setYardInput] = useState(yardFilter);
  const [skuInput, setSkuInput] = useState(skuFilter);
  const [selectedItem, setSelectedItem] = useState(null);

  useEffect(() => {
    setYardInput(yardFilter);
    setSkuInput(skuFilter);
  }, [yardFilter, skuFilter]);

  const query = useQuery({
    queryKey: [actor, company, 'stock', yardFilter, skuFilter],
    queryFn: ({ signal }) =>
      getStock({ token, company, yard: yardFilter, sku: skuFilter, signal }),
    enabled: Boolean(actor && token && company),
  });

  function applyFilters(e) {
    e.preventDefault();
    onUpdateParams({ yard: yardInput.trim(), sku: skuInput.trim() });
  }

  function clearFilters() {
    setYardInput('');
    setSkuInput('');
    onUpdateParams({});
  }

  const items = query.data ? sortStock(query.data.items) : [];

  const summary = useMemo(() => {
    const yards = new Set();
    const skus = new Set();
    const byUnit = new Map();
    for (const row of items) {
      if (row.yard) yards.add(row.yard);
      if (row.sku) skus.add(row.sku);
      const unit = row.unit || 'Units';
      const qty = Number(row.quantity);
      if (Number.isFinite(qty)) {
        byUnit.set(unit, (byUnit.get(unit) || 0) + qty);
      }
    }
    return {
      yardCount: yards.size,
      skuCount: skus.size,
      unitTotals: Array.from(byUnit.entries()),
    };
  }, [items]);

  const columns = [
    {
      key: 'yard',
      label: 'Yard',
      render: (row) => <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">{row.yard}</span>,
    },
    {
      key: 'sku',
      label: 'SKU',
      render: (row) => (
        <code className="px-sm py-0.5 rounded-sm bg-light-surface-secondary dark:bg-dark-surface-elevated font-mono text-mono-sm">
          {row.sku}
        </code>
      ),
    },
    {
      key: 'label',
      label: 'Material',
      render: (row) => <span className="font-medium">{row.label}</span>,
    },
    {
      key: 'quantity',
      label: 'Quantity',
      align: 'right',
      render: (row) => <strong className="tabular-nums font-headline text-title-md">{row.quantity}</strong>,
    },
    {
      key: 'unit',
      label: 'Unit',
      render: (row) => <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">{row.unit}</span>,
    },
    {
      key: 'source',
      label: 'Source',
      render: () => (
        <StatusBadge tone="primary" icon="database">
          Tally stock
        </StatusBadge>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Stock Overview"
        subtitle={
          query.data?.meta ? (
            <>
              Unit-separated TallyPrime closing stock · Cutoff{' '}
              <span className="tabular-nums">{formatIST(query.data.meta.cutoff)}</span>
            </>
          ) : (
            'Unit-separated TallyPrime closing stock'
          )
        }
        badge={
          <div className="flex items-center gap-xs">
            <StatusBadge tone="info" icon="info">
              Read-only Tally stock
            </StatusBadge>
            {query.isFetching && !query.isPending && (
              <StatusBadge tone="primary">Refreshing…</StatusBadge>
            )}
          </div>
        }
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
            label="Tracked Positions"
            value={`${items.length} Rows`}
            subtext={`${summary.yardCount} Yard(s) · ${summary.skuCount} Unique SKU(s)`}
            icon="inventory_2"
          />
          {summary.unitTotals.slice(0, 4).map(([unit, total]) => (
            <MetricCard
              key={unit}
              colSpan="col-span-6 sm:col-span-3 lg:col-span-2"
              label={`Total (${unit})`}
              value={total.toLocaleString('en-IN', { maximumFractionDigits: 3 })}
              subtext="Unit-separated sum"
              icon="straighten"
            />
          ))}
        </BentoGrid>
      )}

      <FilterBar onSubmit={applyFilters}>
        <FormField
          label="Yard"
          className="flex-1 min-w-[160px]"
          inputProps={{
            type: 'text',
            placeholder: 'e.g. A',
            value: yardInput,
            onChange: (e) => setYardInput(e.target.value),
          }}
        />
        <FormField
          label="SKU"
          className="flex-1 min-w-[160px]"
          inputProps={{
            type: 'text',
            placeholder: 'e.g. T12',
            value: skuInput,
            onChange: (e) => setSkuInput(e.target.value),
          }}
        />
        <Button type="submit" variant="primary">
          <Icon name="filter_list" className="text-title-md" />
          <span>Apply filters</span>
        </Button>
        {(yardFilter || skuFilter) && (
          <Button type="button" variant="secondary" onClick={clearFilters}>
            Clear
          </Button>
        )}
      </FilterBar>

      {query.isPending ? (
        <SkeletonLoader rows={6} />
      ) : query.isError ? (
        renderApiFailure(query.error, {
          fallbackTitle: 'Could not load stock',
          onRetry: () => query.refetch(),
        })
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          rowKey={(row) => `${row.yard}-${row.sku}`}
          onRowClick={(row) => setSelectedItem(row)}
          selectedKey={selectedItem ? `${selectedItem.yard}-${selectedItem.sku}` : null}
          emptyState={
            <EmptyState
              icon="inventory_2"
              title="No matching stock"
              message="No positions matched the current yard and SKU filters."
              action={
                (yardFilter || skuFilter) && (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                )
              }
            />
          }
        />
      )}

      <Drawer
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={selectedItem?.label || 'Material Position'}
        subtitle={selectedItem ? `${selectedItem.yard} · ${selectedItem.sku}` : ''}
        footer={
          <Button variant="secondary" onClick={() => setSelectedItem(null)}>
            Close
          </Button>
        }
      >
        {selectedItem && (
          <div className="flex flex-col gap-lg">
            <div className="bg-primary-emerald text-white rounded-card p-lg flex items-center justify-between">
              <div>
                <span className="font-label text-label-sm text-soft-mint block">Closing Quantity</span>
                <span className="font-display text-display-md tabular-nums">
                  {selectedItem.quantity} {selectedItem.unit}
                </span>
              </div>
              <Icon name="inventory_2" className="text-display-md text-accent-lime" />
            </div>

            <dl className="divide-y divide-light-border dark:divide-dark-border rounded-card border border-light-border dark:border-dark-border">
              <div className="p-md flex justify-between gap-sm">
                <dt className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Yard / Godown</dt>
                <dd className="font-label text-label-md font-semibold">{selectedItem.yard}</dd>
              </div>
              <div className="p-md flex justify-between gap-sm">
                <dt className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">SKU Code</dt>
                <dd className="font-mono text-mono-sm">{selectedItem.sku}</dd>
              </div>
              <div className="p-md flex justify-between gap-sm">
                <dt className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Source</dt>
                <dd><StatusBadge tone="primary">Tally stock</StatusBadge></dd>
              </div>
              {query.data?.meta?.cutoff && (
                <div className="p-md flex justify-between gap-sm">
                  <dt className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">Snapshot Cutoff</dt>
                  <dd className="font-mono text-mono-sm tabular-nums">{formatIST(query.data.meta.cutoff)}</dd>
                </div>
              )}
            </dl>
          </div>
        )}
      </Drawer>
    </div>
  );
}
