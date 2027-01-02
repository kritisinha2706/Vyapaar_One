import { useState, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPurchaseOrder,
  fetchInventoryBalances,
  recordOpeningStock,
  runRebuildCheck,
} from '../opsApi.js';
import { renderApiFailure } from '../components/StatePanel.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, ChartCard, MetricCard } from '../components/ui/BentoCard.jsx';
import { FilterBar, FormField } from '../components/ui/FormControls.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { Toast } from '../components/ui/Overlays.jsx';
import { EmptyState, SkeletonLoader } from '../components/ui/FeedbackStates.jsx';

export function InventoryView({ actor, token, company }) {
  const queryClient = useQueryClient();

  const [godownInput, setGodownInput] = useState('');
  const [skuInput, setSkuInput] = useState('');
  const [godown, setGodown] = useState('');
  const [sku, setSku] = useState('');

  const [rebuildResult, setRebuildResult] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const [opening, setOpening] = useState({
    godown: '',
    sku: '',
    qty: '',
    unit: 'MT',
    note: '',
  });

  const [po, setPo] = useState({
    supplier: '',
    godown: '',
    sku: '',
    qty: '',
    unit: 'MT',
  });

  const balancesQuery = useQuery({
    queryKey: [actor, company, 'ops-balances', godown, sku],
    queryFn: ({ signal }) => fetchInventoryBalances({ token, company, godown, sku, signal }),
    enabled: Boolean(actor && token && company),
  });

  const rebuildMutation = useMutation({
    mutationFn: () => runRebuildCheck({ token, company }),
    onSuccess: (data) => {
      const ok =
        data?.ok ??
        data?.matched ??
        (Array.isArray(data?.mismatches) ? data.mismatches.length === 0 : false);
      setRebuildResult({ ok, data });
    },
    onError: (err) => {
      setRebuildResult({ ok: false, error: err });
    },
  });

  const openingMutation = useMutation({
    mutationFn: (payload) => recordOpeningStock({ token, company, payload }),
    onSuccess: (data, vars) => {
      const balance = data?.balance;
      setFeedback({
        tone: 'success',
        title: 'Opening stock recorded',
        message:
          data?.message ||
          (balance?.sku
            ? `Stock entry saved for ${balance.godown} / ${balance.sku} (sellable: ${balance.sellable}).`
            : `Stock entry saved for ${vars.godown} / ${vars.sku}.`),
      });
      setOpening((s) => ({ godown: '', sku: '', qty: '', unit: s.unit, note: '' }));
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-balances'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        title: err?.code ? `Opening stock failed (${err.code})` : 'Opening stock failed',
        message: err?.message || 'Could not record opening stock.',
      });
    },
  });

  const poMutation = useMutation({
    mutationFn: (payload) => createPurchaseOrder({ token, company, payload }),
    onSuccess: (data, vars) => {
      const poNumber =
        data?.purchaseOrder?.id || data?.number || data?.po?.number || data?.id || 'created';
      setFeedback({
        tone: 'success',
        title: 'Purchase order created',
        message: `PO ${poNumber} created for ${vars.supplier}.`,
      });
      setPo((s) => ({ supplier: '', godown: '', sku: '', qty: '', unit: s.unit }));
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-balances'] });
    },
    onError: (err) => {
      setFeedback({
        tone: 'error',
        title: err?.code ? `PO creation failed (${err.code})` : 'PO creation failed',
        message: err?.message || 'Could not create purchase order.',
      });
    },
  });

  function applyFilters(e) {
    e.preventDefault();
    setGodown(godownInput.trim());
    setSku(skuInput.trim());
  }

  function clearFilters() {
    setGodownInput('');
    setSkuInput('');
    setGodown('');
    setSku('');
  }

  function handleOpeningSubmit(e) {
    e.preventDefault();
    setFeedback(null);
    openingMutation.mutate({
      godown: opening.godown.trim(),
      sku: opening.sku.trim(),
      sellable: String(opening.qty).trim(),
      damaged: '0',
    });
  }

  function handlePoSubmit(e) {
    e.preventDefault();
    setFeedback(null);
    poMutation.mutate({
      supplier: po.supplier.trim(),
      godown: po.godown.trim(),
      sku: po.sku.trim(),
      orderedQty: String(po.qty).trim(),
    });
  }

  const rawRows = balancesQuery.data;
  const items = Array.isArray(rawRows)
    ? rawRows
    : Array.isArray(rawRows?.items)
      ? rawRows.items
      : Array.isArray(rawRows?.balances)
        ? rawRows.balances
        : [];

  const stats = useMemo(() => {
    const godowns = new Set();
    let reservedPositions = 0;
    let damagedPositions = 0;
    let poPendingPositions = 0;
    for (const r of items) {
      const g = r.godown ?? r.godownCode ?? r.yard;
      if (g) godowns.add(g);
      if (Number(r.reserved ?? r.reservedQty ?? 0) > 0) reservedPositions += 1;
      if (Number(r.damaged ?? r.damagedQty ?? 0) > 0) damagedPositions += 1;
      if (Number(r.poPending ?? 0) > 0) poPendingPositions += 1;
    }
    return {
      godowns: godowns.size,
      reservedPositions,
      damagedPositions,
      poPendingPositions,
    };
  }, [items]);

  const columns = [
    {
      key: 'godown',
      label: 'Godown',
      render: (row) => <strong>{row.godown ?? row.godownCode ?? row.yard ?? '—'}</strong>,
    },
    {
      key: 'sku',
      label: 'SKU',
      render: (row) => (
        <code className="px-sm py-0.5 rounded-sm bg-light-surface-secondary dark:bg-dark-surface-elevated font-mono text-mono-sm">
          {row.sku ?? row.skuCode ?? '—'}
        </code>
      ),
    },
    {
      key: 'sellable',
      label: 'Sellable',
      align: 'right',
      render: (row) => row.sellable ?? row.physical ?? row.physicalQty ?? '0',
    },
    {
      key: 'damaged',
      label: 'Damaged',
      align: 'right',
      render: (row) => {
        const val = row.damaged ?? row.damagedQty ?? '0';
        return Number(val) > 0 ? (
          <span className="text-danger font-semibold">{val}</span>
        ) : (
          <span className="text-light-text-secondary dark:text-dark-text-secondary">{val}</span>
        );
      },
    },
    {
      key: 'reserved',
      label: 'Reserved',
      align: 'right',
      render: (row) => row.reserved ?? row.reservedQty ?? '0',
    },
    {
      key: 'available',
      label: 'Available',
      align: 'right',
      render: (row) => (
        <strong className="text-primary-emerald dark:text-accent-lime font-headline">
          {row.available ?? row.availableQty ?? '0'}
        </strong>
      ),
    },
    {
      key: 'inTransit',
      label: 'In transit',
      align: 'right',
      render: (row) => row.inTransit ?? '0',
    },
    {
      key: 'poPending',
      label: 'PO pending',
      align: 'right',
      render: (row) => row.poPending ?? '0',
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Inventory & Warehouse Operations"
        subtitle={
          <>
            Operational ledger balances by godown and SKU · <strong>{company}</strong>
          </>
        }
        badge={
          balancesQuery.isFetching && !balancesQuery.isPending ? (
            <StatusBadge tone="primary">Refreshing…</StatusBadge>
          ) : null
        }
        actions={
          <Button
            variant="secondary"
            disabled={rebuildMutation.isPending}
            onClick={() => {
              setRebuildResult(null);
              rebuildMutation.mutate();
            }}
          >
            <Icon name="fact_check" className="text-title-md" />
            <span>{rebuildMutation.isPending ? 'Verifying…' : 'Verify ledger rebuild'}</span>
          </Button>
        }
      />

      {rebuildResult && (
        <Toast
          tone={rebuildResult.ok ? 'success' : 'error'}
          title={
            rebuildResult.ok
              ? 'Ledger rebuild check passed'
              : rebuildResult.error
                ? `Ledger rebuild check failed (${rebuildResult.error.code})`
                : 'Ledger rebuild mismatch detected'
          }
          message={
            rebuildResult.error
              ? rebuildResult.error.message
              : rebuildResult.ok
                ? `All operational balances match the rebuilt ledger (${rebuildResult.data?.checked ?? items.length} positions checked).`
                : `${rebuildResult.data?.mismatches?.length ?? 0} mismatch(es) found between stored balances and ledger rebuild.`
          }
          onDismiss={() => setRebuildResult(null)}
        />
      )}

      {feedback && (
        <Toast
          tone={feedback.tone}
          title={feedback.title}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {!balancesQuery.isPending && !balancesQuery.isError && (
        <BentoGrid>
          <MetricCard
            variant="hero"
            colSpan="col-span-12 lg:col-span-4"
            label="Operational Positions"
            value={`${items.length} SKUs`}
            subtext={`Across ${stats.godowns} active godown(s)`}
            icon="warehouse"
          />
          <MetricCard
            colSpan="col-span-6 lg:col-span-2"
            label="Reserved Lines"
            value={String(stats.reservedPositions)}
            subtext="Allocated to orders"
            icon="lock_clock"
          />
          <MetricCard
            colSpan="col-span-6 lg:col-span-3"
            label="PO Pending Lines"
            value={String(stats.poPendingPositions)}
            subtext="Inbound supplier stock"
            icon="receipt_long"
          />
          <MetricCard
            colSpan="col-span-12 lg:col-span-3"
            label="Damaged Positions"
            value={String(stats.damagedPositions)}
            subtext="Quarantined / non-sellable"
            icon="report_problem"
          />
        </BentoGrid>
      )}

      <FilterBar onSubmit={applyFilters}>
        <FormField
          label="Godown"
          className="flex-1 min-w-[150px]"
          inputProps={{
            type: 'text',
            placeholder: 'e.g. A',
            value: godownInput,
            onChange: (e) => setGodownInput(e.target.value),
          }}
        />
        <FormField
          label="SKU"
          className="flex-1 min-w-[150px]"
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
        {(godown || sku) && (
          <Button type="button" variant="secondary" onClick={clearFilters}>
            Clear
          </Button>
        )}
      </FilterBar>

      {balancesQuery.isPending ? (
        <SkeletonLoader rows={5} />
      ) : balancesQuery.isError ? (
        renderApiFailure(balancesQuery.error, {
          fallbackTitle: 'Could not load inventory balances',
          onRetry: () => balancesQuery.refetch(),
        })
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          rowKey={(row, idx) =>
            `${row.godown ?? row.godownCode ?? row.yard ?? 'g'}-${row.sku ?? row.skuCode ?? 's'}-${idx}`
          }
          emptyState={
            <EmptyState
              icon="warehouse"
              title="No operational balances"
              message="Record opening stock below or adjust your godown/SKU filters."
            />
          }
        />
      )}

      <BentoGrid>
        <ChartCard
          colSpan="col-span-12 lg:col-span-6"
          title="Record opening stock"
          subtitle="Seed an initial physical balance in the operational ledger."
          icon="add_box"
        >
          <form onSubmit={handleOpeningSubmit} className="flex flex-col gap-md">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-md">
              <FormField
                label="Godown"
                required
                inputProps={{
                  placeholder: 'A',
                  value: opening.godown,
                  onChange: (e) => setOpening((s) => ({ ...s, godown: e.target.value })),
                }}
              />
              <FormField
                label="SKU"
                required
                inputProps={{
                  placeholder: 'T12',
                  value: opening.sku,
                  onChange: (e) => setOpening((s) => ({ ...s, sku: e.target.value })),
                }}
              />
              <FormField
                label="Qty"
                required
                inputProps={{
                  type: 'number',
                  step: 'any',
                  min: '0.000001',
                  placeholder: '100',
                  className: 'tabular-nums',
                  value: opening.qty,
                  onChange: (e) => setOpening((s) => ({ ...s, qty: e.target.value })),
                }}
              />
              <FormField
                label="Unit"
                inputProps={{
                  placeholder: 'MT',
                  value: opening.unit,
                  onChange: (e) => setOpening((s) => ({ ...s, unit: e.target.value })),
                }}
              />
            </div>
            <div className="flex flex-wrap items-end gap-md">
              <FormField
                label="Note (optional)"
                className="flex-1 min-w-[180px]"
                inputProps={{
                  placeholder: 'Initial yard count',
                  value: opening.note,
                  onChange: (e) => setOpening((s) => ({ ...s, note: e.target.value })),
                }}
              />
              <Button type="submit" variant="primary" disabled={openingMutation.isPending}>
                <Icon name="save" className="text-title-md" />
                <span>{openingMutation.isPending ? 'Saving…' : 'Record stock'}</span>
              </Button>
            </div>
          </form>
        </ChartCard>

        <ChartCard
          colSpan="col-span-12 lg:col-span-6"
          title="Create purchase order"
          subtitle="Draft an inbound supplier PO to receive stock against."
          icon="receipt_long"
        >
          <form onSubmit={handlePoSubmit} className="flex flex-col gap-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-md">
              <FormField
                label="Supplier"
                required
                inputProps={{
                  placeholder: 'SUP-01',
                  value: po.supplier,
                  onChange: (e) => setPo((s) => ({ ...s, supplier: e.target.value })),
                }}
              />
              <FormField
                label="Godown"
                required
                inputProps={{
                  placeholder: 'A',
                  value: po.godown,
                  onChange: (e) => setPo((s) => ({ ...s, godown: e.target.value })),
                }}
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-md items-end">
              <FormField
                label="SKU"
                required
                className="col-span-2 sm:col-span-1"
                inputProps={{
                  placeholder: 'T12',
                  value: po.sku,
                  onChange: (e) => setPo((s) => ({ ...s, sku: e.target.value })),
                }}
              />
              <FormField
                label="Qty"
                required
                inputProps={{
                  type: 'number',
                  step: 'any',
                  min: '0.000001',
                  placeholder: '50',
                  className: 'tabular-nums',
                  value: po.qty,
                  onChange: (e) => setPo((s) => ({ ...s, qty: e.target.value })),
                }}
              />
              <FormField
                label="Unit"
                inputProps={{
                  placeholder: 'MT',
                  value: po.unit,
                  onChange: (e) => setPo((s) => ({ ...s, unit: e.target.value })),
                }}
              />
              <Button type="submit" variant="primary" disabled={poMutation.isPending}>
                <Icon name="add_shopping_cart" className="text-title-md" />
                <span>{poMutation.isPending ? 'Creating…' : 'Create PO'}</span>
              </Button>
            </div>
          </form>
        </ChartCard>
      </BentoGrid>
    </div>
  );
}
