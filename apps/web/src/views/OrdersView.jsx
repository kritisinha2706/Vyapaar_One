import { useState, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  approveOrder,
  cancelOrderRemainder,
  createOrder,
  fetchOrders,
  submitOrder,
} from '../opsApi.js';
import { formatINR } from '../utils.js';
import { renderApiFailure } from '../components/StatePanel.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, ChartCard, MetricCard } from '../components/ui/BentoCard.jsx';
import { FormField } from '../components/ui/FormControls.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { ConfirmationDialog, Drawer, Toast } from '../components/ui/Overlays.jsx';
import { EmptyState, SkeletonLoader } from '../components/ui/FeedbackStates.jsx';

function statusBadgeTone(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'approved' || s === 'fulfilled' || s === 'dispatched') return 'success';
  if (s === 'cancelled' || s === 'rejected' || s === 'credit_blocked') return 'danger';
  if (
    s === 'submitted' ||
    s === 'pending' ||
    s === 'pending_approval' ||
    s === 'partial' ||
    s === 'partially_cancelled'
  ) {
    return 'warning';
  }
  return 'primary';
}

function summarizeItems(order) {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items
      .map((i) => `${i.sku ?? i.skuCode} (${i.qty ?? i.quantity}${i.unit ? ` ${i.unit}` : ''})`)
      .join(', ');
  }
  if (Array.isArray(order.lines) && order.lines.length > 0) {
    return order.lines
      .map((i) => `${i.sku ?? i.skuCode} (${i.qty ?? i.quantity}${i.unit ? ` ${i.unit}` : ''})`)
      .join(', ');
  }
  return order.itemCount != null ? `${order.itemCount} item(s)` : '—';
}

export function OrdersView({ actor, token, company }) {
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    party: '',
    godown: '',
    sku: '',
    qty: '',
    unit: 'MT',
  });
  const [exceptionReason, setExceptionReason] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const ordersQuery = useQuery({
    queryKey: [actor, company, 'ops-orders'],
    queryFn: ({ signal }) => fetchOrders({ token, company, signal }),
    enabled: Boolean(actor && token && company),
  });

  function showError(actionLabel, err) {
    const code = err?.code && err.code !== `HTTP_${err?.status}` ? ` (${err.code})` : '';
    setFeedback({
      tone: 'error',
      title: `${actionLabel} failed${code}`,
      message: err?.message || 'The server rejected this request.',
      requestId: err?.requestId,
    });
  }

  const createMutation = useMutation({
    mutationFn: (payload) => createOrder({ token, company, payload }),
    onSuccess: (data, vars) => {
      const label = data?.order?.id || data?.number || data?.order?.number || data?.id || 'draft';
      setFeedback({
        tone: 'success',
        title: 'Order created',
        message: `Order ${label} saved for ${vars.partyCode}.`,
      });
      setForm({ party: '', godown: '', sku: '', qty: '', unit: form.unit });
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-orders'] });
    },
    onError: (err) => showError('Create order', err),
  });

  const submitMutation = useMutation({
    mutationFn: ({ orderId, expectedVersion }) =>
      submitOrder({ token, company, orderId, expectedVersion }),
    onSuccess: () => {
      setFeedback({ tone: 'success', title: 'Order submitted', message: 'Order moved to submitted state.' });
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-orders'] });
    },
    onError: (err) => showError('Submit order', err),
  });

  const approveMutation = useMutation({
    mutationFn: ({ orderId, expectedVersion, reason }) =>
      approveOrder({ token, company, orderId, expectedVersion, exceptionReason: reason }),
    onSuccess: () => {
      setFeedback({ tone: 'success', title: 'Order approved', message: 'Stock reserved and order approved.' });
      setExceptionReason('');
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-orders'] });
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-balances'] });
    },
    onError: (err) => showError('Approve order', err),
  });

  const cancelMutation = useMutation({
    mutationFn: ({ orderId, expectedVersion, reason }) =>
      cancelOrderRemainder({ token, company, orderId, expectedVersion, reason }),
    onSuccess: () => {
      setFeedback({
        tone: 'success',
        title: 'Remainder cancelled',
        message: 'Remaining open quantity has been cancelled.',
      });
      setCancelTarget(null);
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-orders'] });
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-balances'] });
    },
    onError: (err) => showError('Cancel remainder', err),
  });

  function handleCreate(e) {
    e.preventDefault();
    setFeedback(null);
    createMutation.mutate({
      partyCode: form.party.trim(),
      godown: form.godown.trim(),
      lines: [
        {
          sku: form.sku.trim(),
          qty: String(form.qty).trim(),
        },
      ],
    });
  }

  const rawOrders = ordersQuery.data;
  const orders = Array.isArray(rawOrders)
    ? rawOrders
    : Array.isArray(rawOrders?.items)
      ? rawOrders.items
      : Array.isArray(rawOrders?.orders)
        ? rawOrders.orders
        : [];

  const anyActionPending =
    submitMutation.isPending || approveMutation.isPending || cancelMutation.isPending;

  const stats = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let totalValue = 0;
    for (const o of orders) {
      const s = String(o.status || '').toLowerCase();
      if (s === 'submitted' || s === 'pending' || s === 'pending_approval' || s === 'credit_blocked') {
        pending += 1;
      } else if (s === 'approved' || s === 'fulfilled' || s === 'dispatched') {
        approved += 1;
      }
      totalValue += Number(o.totalAmount ?? o.total ?? o.totalInr ?? o.amount ?? 0) || 0;
    }
    return { pending, approved, totalValue: totalValue.toFixed(2) };
  }, [orders]);

  const columns = [
    {
      key: 'number',
      label: 'Order #',
      render: (order) => {
        const id = order.id ?? order.orderId ?? order.number;
        return (
          <strong className="font-mono text-mono-sm text-light-on-surface dark:text-dark-on-surface">
            {order.number ?? id}
          </strong>
        );
      },
    },
    {
      key: 'party',
      label: 'Party',
      render: (order) => <span className="font-medium">{order.party ?? order.partyCode ?? '—'}</span>,
    },
    {
      key: 'items',
      label: 'Items',
      render: (order) => summarizeItems(order),
    },
    {
      key: 'total',
      label: 'Total (INR)',
      align: 'right',
      render: (order) => (
        <strong className="tabular-nums font-headline">
          {formatINR(order.totalAmount ?? order.total ?? order.totalInr ?? order.amount)}
        </strong>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (order) => {
        const status = order.status ?? 'draft';
        return <StatusBadge tone={statusBadgeTone(status)}>{status}</StatusBadge>;
      },
    },
    {
      key: 'version',
      label: 'Version',
      align: 'right',
      render: (order) => (
        <span className="font-mono text-mono-sm text-light-text-secondary dark:text-dark-text-secondary">
          v{order.version ?? order.expectedVersion ?? 1}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (order) => {
        const id = order.id ?? order.orderId ?? order.number;
        const orderRef = order.number ?? id;
        const version = order.version ?? order.expectedVersion ?? 1;
        const statusKey = String(order.status ?? 'draft').toLowerCase();
        const canSubmit = statusKey === 'draft';
        const canApprove =
          statusKey === 'submitted' ||
          statusKey === 'pending' ||
          statusKey === 'pending_approval' ||
          statusKey === 'credit_blocked';
        const canCancel = statusKey === 'approved' || statusKey === 'partially_cancelled';

        return (
          <div className="flex flex-wrap gap-xs" onClick={(e) => e.stopPropagation()}>
            {canSubmit && (
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Submit order ${orderRef}`}
                disabled={anyActionPending}
                onClick={() => {
                  setFeedback(null);
                  submitMutation.mutate({ orderId: id, expectedVersion: version });
                }}
              >
                Submit
              </Button>
            )}
            {canApprove && (
              <Button
                size="sm"
                variant="primary"
                aria-label={`Approve order ${orderRef}`}
                disabled={anyActionPending}
                onClick={() => {
                  setFeedback(null);
                  approveMutation.mutate({
                    orderId: id,
                    expectedVersion: version,
                    reason: exceptionReason,
                  });
                }}
              >
                Approve
              </Button>
            )}
            {canCancel && (
              <Button
                size="sm"
                variant="secondary"
                aria-label={`Cancel remainder for order ${orderRef}`}
                disabled={anyActionPending}
                onClick={() => setCancelTarget({ orderId: id, orderRef, expectedVersion: version })}
              >
                Cancel remainder
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Sales Order Lifecycle"
        subtitle={
          <>
            Credit checks, stock reservations, and optimistic version locking · <strong>{company}</strong>
          </>
        }
        badge={
          ordersQuery.isFetching && !ordersQuery.isPending ? (
            <StatusBadge tone="primary">Refreshing…</StatusBadge>
          ) : null
        }
        actions={
          <Button variant="secondary" onClick={() => ordersQuery.refetch()}>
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
          requestId={feedback.requestId}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {!ordersQuery.isPending && !ordersQuery.isError && (
        <BentoGrid>
          <MetricCard
            variant="hero"
            colSpan="col-span-12 lg:col-span-5"
            label="Order Book Value"
            value={formatINR(stats.totalValue)}
            subtext={`${orders.length} total order(s)`}
            icon="shopping_bag"
          />
          <MetricCard
            colSpan="col-span-6 lg:col-span-3"
            label="Pending Approval"
            value={String(stats.pending)}
            subtext="Awaiting review or override"
            icon="pending_actions"
          />
          <MetricCard
            colSpan="col-span-6 lg:col-span-4"
            label="Approved / Reserved"
            value={String(stats.approved)}
            subtext="Stock allocated in godowns"
            icon="check_circle"
          />
        </BentoGrid>
      )}

      <BentoGrid>
        <ChartCard
          colSpan="col-span-12 lg:col-span-8"
          title="New sales order"
          subtitle="Create a draft order. Server validates quote, stock, and credit limit."
          icon="add_shopping_cart"
        >
          <form onSubmit={handleCreate} className="grid grid-cols-2 sm:grid-cols-6 gap-md items-end">
            <FormField
              label="Party"
              required
              className="col-span-2 sm:col-span-1"
              inputProps={{
                placeholder: 'D01',
                value: form.party,
                onChange: (e) => setForm((s) => ({ ...s, party: e.target.value })),
              }}
            />
            <FormField
              label="Godown"
              required
              className="col-span-1"
              inputProps={{
                placeholder: 'A',
                value: form.godown,
                onChange: (e) => setForm((s) => ({ ...s, godown: e.target.value })),
              }}
            />
            <FormField
              label="SKU"
              required
              className="col-span-1"
              inputProps={{
                placeholder: 'T12',
                value: form.sku,
                onChange: (e) => setForm((s) => ({ ...s, sku: e.target.value })),
              }}
            />
            <FormField
              label="Qty"
              required
              className="col-span-1"
              inputProps={{
                type: 'number',
                step: 'any',
                min: '0.000001',
                placeholder: '10',
                className: 'tabular-nums',
                value: form.qty,
                onChange: (e) => setForm((s) => ({ ...s, qty: e.target.value })),
              }}
            />
            <FormField
              label="Unit"
              className="col-span-1"
              inputProps={{
                placeholder: 'MT',
                value: form.unit,
                onChange: (e) => setForm((s) => ({ ...s, unit: e.target.value })),
              }}
            />
            <Button
              type="submit"
              variant="primary"
              disabled={createMutation.isPending}
              className="col-span-2 sm:col-span-1"
            >
              <Icon name="add" className="text-title-md" />
              <span>{createMutation.isPending ? 'Creating…' : 'Create'}</span>
            </Button>
          </form>
        </ChartCard>

        <ChartCard
          colSpan="col-span-12 lg:col-span-4"
          title="Owner Credit Override"
          subtitle="Optional reason when approving over-limit orders"
          icon="admin_panel_settings"
        >
          <FormField
            label="Exception reason"
            inputProps={{
              type: 'text',
              placeholder: 'e.g. Post-dated cheque received',
              value: exceptionReason,
              onChange: (e) => setExceptionReason(e.target.value),
            }}
          />
        </ChartCard>
      </BentoGrid>

      {ordersQuery.isPending ? (
        <SkeletonLoader rows={6} />
      ) : ordersQuery.isError ? (
        renderApiFailure(ordersQuery.error, {
          fallbackTitle: 'Could not load orders',
          onRetry: () => ordersQuery.refetch(),
        })
      ) : (
        <DataTable
          columns={columns}
          rows={orders}
          rowKey={(order) => order.id ?? order.orderId ?? order.number}
          onRowClick={(order) => setSelectedOrder(order)}
          selectedKey={selectedOrder ? selectedOrder.id ?? selectedOrder.orderId ?? selectedOrder.number : null}
          emptyState={
            <EmptyState
              icon="shopping_bag"
              title="No orders yet"
              message="Create a new order above to start the order lifecycle."
            />
          }
        />
      )}

      <Drawer
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={`Order ${selectedOrder?.number ?? selectedOrder?.id ?? ''}`}
        subtitle={`Party ${selectedOrder?.party ?? selectedOrder?.partyCode ?? '—'}`}
        footer={
          <Button variant="secondary" onClick={() => setSelectedOrder(null)}>
            Close
          </Button>
        }
      >
        {selectedOrder && (
          <div className="flex flex-col gap-lg">
            <div className="flex items-center justify-between">
              <StatusBadge tone={statusBadgeTone(selectedOrder.status)}>
                {selectedOrder.status ?? 'draft'}
              </StatusBadge>
              <span className="font-mono text-mono-sm text-light-text-secondary dark:text-dark-text-secondary">
                Version v{selectedOrder.version ?? selectedOrder.expectedVersion ?? 1}
              </span>
            </div>
            <div className="p-lg rounded-card bg-light-surface-secondary dark:bg-dark-surface-elevated">
              <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary block">
                Order Total
              </span>
              <span className="font-display text-display-md tabular-nums">
                {formatINR(
                  selectedOrder.totalAmount ??
                    selectedOrder.total ??
                    selectedOrder.totalInr ??
                    selectedOrder.amount
                )}
              </span>
            </div>
            <div>
              <h3 className="font-headline text-title-md mb-xs">Line Items</h3>
              <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary">
                {summarizeItems(selectedOrder)}
              </p>
            </div>
          </div>
        )}
      </Drawer>

      <ConfirmationDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => {
          if (!cancelTarget) return;
          setFeedback(null);
          cancelMutation.mutate({
            orderId: cancelTarget.orderId,
            expectedVersion: cancelTarget.expectedVersion,
            reason: 'Cancelled from Orders view',
          });
        }}
        title={`Cancel remainder for ${cancelTarget?.orderRef ?? ''}?`}
        message="This will release any remaining unfulfilled stock reservations for this order."
        confirmLabel="Cancel remainder"
        variant="danger"
        loading={cancelMutation.isPending}
      />
    </div>
  );
}
