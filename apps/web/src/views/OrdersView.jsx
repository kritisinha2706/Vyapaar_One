import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  approveOrder,
  cancelOrderRemainder,
  createOrder,
  fetchOrders,
  submitOrder,
} from '../opsApi.js';
import { formatINR } from '../utils.js';
import { StatePanel, renderApiFailure } from '../components/StatePanel.jsx';

function statusBadgeTone(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'approved' || s === 'fulfilled' || s === 'dispatched') return 'success';
  if (s === 'cancelled' || s === 'rejected' || s === 'credit_blocked') return 'error';
  if (s === 'submitted' || s === 'pending' || s === 'pending_approval' || s === 'partial') {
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
    onSuccess: (data) => {
      const label = data?.number || data?.order?.number || data?.id || 'draft';
      setFeedback({
        tone: 'success',
        title: 'Order created',
        message: `Order ${label} saved for ${form.party.trim()}.`,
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
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-orders'] });
      queryClient.invalidateQueries({ queryKey: [actor, company, 'ops-balances'] });
    },
    onError: (err) => showError('Cancel remainder', err),
  });

  function handleCreate(e) {
    e.preventDefault();
    setFeedback(null);
    createMutation.mutate({
      party: form.party.trim(),
      lines: [
        {
          godown: form.godown.trim(),
          sku: form.sku.trim(),
          qty: String(form.qty).trim(),
          unit: form.unit.trim() || 'MT',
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

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Orders</h1>
          <p className="page-subtitle">
            Sales order lifecycle with credit checks, reservations, and version locking ·{' '}
            <strong>{company}</strong>
          </p>
        </div>
        {ordersQuery.isFetching && !ordersQuery.isPending && (
          <span className="badge badge-primary">Refreshing…</span>
        )}
      </div>

      {feedback && (
        <div
          className={`detail-panel${feedback.tone === 'success' ? ' detail-panel-ok' : ''}`}
          role={feedback.tone === 'success' ? 'status' : 'alert'}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h3>{feedback.title}</h3>
            <button type="button" className="btn" onClick={() => setFeedback(null)}>
              Dismiss
            </button>
          </div>
          <p style={{ margin: 0, color: 'var(--ink-muted)' }}>{feedback.message}</p>
          {feedback.requestId && (
            <p style={{ margin: 0, fontSize: 12 }}>
              Request ID: <code>{feedback.requestId}</code>
            </p>
          )}
        </div>
      )}

      <form className="card" onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>New order</h2>
          <p className="page-subtitle">Create a draft order. Server validates quote, stock, and credit limit.</p>
        </div>
        <div className="filter-bar">
          <label className="filter-group" style={{ minWidth: 120 }}>
            <span>Party</span>
            <input
              className="input"
              required
              placeholder="D01"
              value={form.party}
              onChange={(e) => setForm((s) => ({ ...s, party: e.target.value }))}
            />
          </label>
          <label className="filter-group" style={{ width: 100 }}>
            <span>Godown</span>
            <input
              className="input"
              required
              placeholder="A"
              value={form.godown}
              onChange={(e) => setForm((s) => ({ ...s, godown: e.target.value }))}
            />
          </label>
          <label className="filter-group" style={{ minWidth: 110 }}>
            <span>SKU</span>
            <input
              className="input"
              required
              placeholder="T12"
              value={form.sku}
              onChange={(e) => setForm((s) => ({ ...s, sku: e.target.value }))}
            />
          </label>
          <label className="filter-group" style={{ width: 96 }}>
            <span>Qty</span>
            <input
              className="input tabular"
              required
              type="number"
              step="any"
              min="0.000001"
              placeholder="10"
              value={form.qty}
              onChange={(e) => setForm((s) => ({ ...s, qty: e.target.value }))}
            />
          </label>
          <label className="filter-group" style={{ width: 76 }}>
            <span>Unit</span>
            <input
              className="input"
              placeholder="MT"
              value={form.unit}
              onChange={(e) => setForm((s) => ({ ...s, unit: e.target.value }))}
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Creating…' : 'Create order'}
          </button>
        </div>
      </form>

      <div className="card filter-bar" style={{ alignItems: 'center' }}>
        <label className="filter-group" style={{ flex: 1, minWidth: 240 }}>
          <span>Owner exception reason (optional, used when approving over-limit orders)</span>
          <input
            className="input"
            type="text"
            placeholder="e.g. Post-dated cheque received"
            value={exceptionReason}
            onChange={(e) => setExceptionReason(e.target.value)}
          />
        </label>
      </div>

      {ordersQuery.isPending ? (
        <StatePanel title="Loading orders..." message={`Fetching sales orders for ${company}.`} />
      ) : ordersQuery.isError ? (
        renderApiFailure(ordersQuery.error, {
          fallbackTitle: 'Could not load orders',
          onRetry: () => ordersQuery.refetch(),
        })
      ) : orders.length === 0 ? (
        <StatePanel
          title="No orders yet"
          message="Create a new order above to start the order lifecycle."
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Number</th>
                <th>Party</th>
                <th>Items</th>
                <th className="num-col">Total (INR)</th>
                <th>Status</th>
                <th className="num-col">Version</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const id = order.id ?? order.orderId ?? order.number;
                const orderRef = order.number ?? id;
                const version = order.version ?? order.expectedVersion ?? 1;
                const status = order.status ?? 'draft';
                const statusKey = String(status).toLowerCase();
                const isClosed =
                  statusKey === 'cancelled' || statusKey === 'fulfilled' || statusKey === 'closed';
                const canSubmit = statusKey === 'draft';
                const canApprove =
                  statusKey === 'submitted' ||
                  statusKey === 'pending' ||
                  statusKey === 'pending_approval' ||
                  statusKey === 'credit_blocked';
                const canCancel = !isClosed;

                return (
                  <tr key={id}>
                    <td><strong>{orderRef}</strong></td>
                    <td>{order.party ?? order.partyCode ?? '—'}</td>
                    <td>{summarizeItems(order)}</td>
                    <td className="num-col tabular">
                      <strong>{formatINR(order.total ?? order.totalInr ?? order.amount)}</strong>
                    </td>
                    <td>
                      <span className={`badge badge-${statusBadgeTone(status)}`}>
                        {status}
                      </span>
                    </td>
                    <td className="num-col tabular">v{version}</td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {canSubmit && (
                          <button
                            type="button"
                            className="btn"
                            aria-label={`Submit order ${orderRef}`}
                            disabled={anyActionPending}
                            onClick={() => {
                              setFeedback(null);
                              submitMutation.mutate({ orderId: id, expectedVersion: version });
                            }}
                          >
                            Submit
                          </button>
                        )}
                        {canApprove && (
                          <button
                            type="button"
                            className="btn btn-primary"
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
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            className="btn"
                            aria-label={`Cancel remainder for order ${orderRef}`}
                            disabled={anyActionPending}
                            onClick={() => {
                              setFeedback(null);
                              cancelMutation.mutate({
                                orderId: id,
                                expectedVersion: version,
                                reason: 'Cancelled from Orders view',
                              });
                            }}
                          >
                            Cancel remainder
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
