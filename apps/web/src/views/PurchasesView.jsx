import { useState, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createPurchaseOrder, fetchInventoryBalances } from '../opsApi.js';
import { renderApiFailure } from '../components/StatePanel.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, ChartCard, MetricCard } from '../components/ui/BentoCard.jsx';
import { FormField } from '../components/ui/FormControls.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { Toast } from '../components/ui/Overlays.jsx';
import { EmptyState, SkeletonLoader } from '../components/ui/FeedbackStates.jsx';

export function PurchasesView({ actor, token, company }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState(null);
  const [po, setPo] = useState({
    supplier: '',
    godown: '',
    sku: '',
    qty: '',
    unit: 'MT',
  });

  const balancesQuery = useQuery({
    queryKey: [actor, company, 'ops-balances', '', ''],
    queryFn: ({ signal }) => fetchInventoryBalances({ token, company, signal }),
    enabled: Boolean(actor && token && company),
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
  const allItems = Array.isArray(rawRows)
    ? rawRows
    : Array.isArray(rawRows?.items)
      ? rawRows.items
      : Array.isArray(rawRows?.balances)
        ? rawRows.balances
        : [];

  const pendingPoItems = useMemo(
    () => allItems.filter((r) => Number(r.poPending ?? 0) > 0),
    [allItems]
  );

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Purchase Management"
        subtitle={
          <>
            Create supplier purchase orders and monitor pending inbound quantities · <strong>{company}</strong>
          </>
        }
        actions={
          <Button variant="secondary" onClick={() => balancesQuery.refetch()}>
            <Icon name="refresh" className="text-title-md" />
            <span>Refresh</span>
          </Button>
        }
      />

      {feedback && (
        <Toast
          tone={feedback.tone}
          title={feedback.title}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <BentoGrid>
        <MetricCard
          variant="hero"
          colSpan="col-span-12 lg:col-span-4"
          label="Pending Inbound POs"
          value={`${pendingPoItems.length} Lines`}
          subtext="SKUs with open purchase order quantities"
          icon="receipt_long"
        />
        <ChartCard
          colSpan="col-span-12 lg:col-span-8"
          title="Create Purchase Order"
          subtitle="Draft an inbound supplier PO to receive stock against."
          icon="add_shopping_cart"
        >
          <form onSubmit={handlePoSubmit} className="grid grid-cols-2 sm:grid-cols-6 gap-md items-end">
            <FormField
              label="Supplier"
              required
              className="col-span-2 sm:col-span-2"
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
            <FormField
              label="SKU"
              required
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
            <Button type="submit" variant="primary" disabled={poMutation.isPending}>
              <Icon name="add" className="text-title-md" />
              <span>{poMutation.isPending ? 'Creating…' : 'Create PO'}</span>
            </Button>
          </form>
        </ChartCard>
      </BentoGrid>

      {balancesQuery.isPending ? (
        <SkeletonLoader rows={4} />
      ) : balancesQuery.isError ? (
        renderApiFailure(balancesQuery.error, {
          fallbackTitle: 'Could not load pending purchase positions',
          onRetry: () => balancesQuery.refetch(),
        })
      ) : (
        <DataTable
          columns={[
            {
              key: 'godown',
              label: 'Godown',
              render: (row) => <strong>{row.godown ?? row.godownCode ?? row.yard ?? '—'}</strong>,
            },
            {
              key: 'sku',
              label: 'SKU',
              render: (row) => <code className="font-mono text-mono-sm">{row.sku ?? row.skuCode ?? '—'}</code>,
            },
            {
              key: 'poPending',
              label: 'PO Pending',
              align: 'right',
              render: (row) => <strong className="text-primary-emerald dark:text-accent-lime">{row.poPending}</strong>,
            },
            {
              key: 'available',
              label: 'Current Available',
              align: 'right',
              render: (row) => row.available ?? row.availableQty ?? '0',
            },
            {
              key: 'status',
              label: 'Status',
              render: () => <StatusBadge tone="warning">Inbound expected</StatusBadge>,
            },
          ]}
          rows={pendingPoItems}
          rowKey={(r, i) => `${r.godown ?? r.yard}-${r.sku}-${i}`}
          emptyState={
            <EmptyState
              icon="receipt_long"
              title="No pending PO quantities"
              message="Create a purchase order above to track expected inbound stock."
            />
          }
        />
      )}
    </div>
  );
}
