import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPurchaseOrder,
  fetchInventoryBalances,
  recordOpeningStock,
  runRebuildCheck,
} from '../opsApi.js';
import { StatePanel, renderApiFailure } from '../components/StatePanel.jsx';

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
      const ok = data?.ok ?? data?.matched ?? (Array.isArray(data?.mismatches) ? data.mismatches.length === 0 : false);
      setRebuildResult({ ok, data });
    },
    onError: (err) => {
      setRebuildResult({ ok: false, error: err });
    },
  });

  const openingMutation = useMutation({
    mutationFn: (payload) => recordOpeningStock({ token, company, payload }),
    onSuccess: (data, vars) => {
      setFeedback({
        tone: 'success',
        title: 'Opening stock recorded',
        message: data?.message || `Stock entry saved for ${vars.godown} / ${vars.sku}.`,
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
      const poNumber = data?.number || data?.po?.number || data?.id || 'created';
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
      qty: String(opening.qty).trim(),
      unit: opening.unit.trim() || 'MT',
      note: opening.note.trim() || undefined,
    });
  }

  function handlePoSubmit(e) {
    e.preventDefault();
    setFeedback(null);
    poMutation.mutate({
      supplier: po.supplier.trim(),
      party: po.supplier.trim(),
      lines: [
        {
          godown: po.godown.trim(),
          sku: po.sku.trim(),
          qty: String(po.qty).trim(),
          unit: po.unit.trim() || 'MT',
        },
      ],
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

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Inventory</h1>
          <p className="page-subtitle">
            Operational ledger balances by godown and SKU · <strong>{company}</strong>
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {balancesQuery.isFetching && !balancesQuery.isPending && (
            <span className="badge badge-primary">Refreshing…</span>
          )}
          <button
            type="button"
            className="btn"
            disabled={rebuildMutation.isPending}
            onClick={() => {
              setRebuildResult(null);
              rebuildMutation.mutate();
            }}
          >
            {rebuildMutation.isPending ? 'Verifying…' : 'Verify ledger rebuild'}
          </button>
        </div>
      </div>

      {rebuildResult && (
        <div
          className={`detail-panel${rebuildResult.ok ? ' detail-panel-ok' : ''}`}
          role={rebuildResult.ok ? 'status' : 'alert'}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h3>
              {rebuildResult.ok
                ? 'Ledger rebuild check passed'
                : rebuildResult.error
                  ? `Ledger rebuild check failed (${rebuildResult.error.code})`
                  : 'Ledger rebuild mismatch detected'}
            </h3>
            <span className={`badge badge-${rebuildResult.ok ? 'success' : 'error'}`}>
              {rebuildResult.ok ? 'Match' : 'Mismatch'}
            </span>
          </div>
          <p style={{ margin: 0, color: 'var(--ink-muted)' }}>
            {rebuildResult.error
              ? rebuildResult.error.message
              : rebuildResult.ok
                ? `All operational balances match the rebuilt ledger (${rebuildResult.data?.checked ?? items.length} positions checked).`
                : `${rebuildResult.data?.mismatches?.length ?? 0} mismatch(es) found between stored balances and ledger rebuild.`}
          </p>
        </div>
      )}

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
        </div>
      )}

      <form className="card filter-bar" onSubmit={applyFilters}>
        <label className="filter-group">
          <span>Godown</span>
          <input
            className="input"
            type="text"
            placeholder="e.g. A"
            value={godownInput}
            onChange={(e) => setGodownInput(e.target.value)}
          />
        </label>
        <label className="filter-group">
          <span>SKU</span>
          <input
            className="input"
            type="text"
            placeholder="e.g. T12"
            value={skuInput}
            onChange={(e) => setSkuInput(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary">
          Apply filters
        </button>
        {(godown || sku) && (
          <button type="button" className="btn" onClick={clearFilters}>
            Clear
          </button>
        )}
      </form>

      {balancesQuery.isPending ? (
        <StatePanel
          title="Loading inventory balances..."
          message={`Fetching operational balances for ${company}.`}
        />
      ) : balancesQuery.isError ? (
        renderApiFailure(balancesQuery.error, {
          fallbackTitle: 'Could not load inventory balances',
          onRetry: () => balancesQuery.refetch(),
        })
      ) : items.length === 0 ? (
        <StatePanel
          title="No operational balances"
          message="Record opening stock below or adjust your godown/SKU filters."
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Godown</th>
                <th>SKU</th>
                <th className="num-col">Physical</th>
                <th className="num-col">Damaged</th>
                <th className="num-col">Reserved</th>
                <th className="num-col">Available</th>
                <th className="num-col">Shortage</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row, idx) => {
                const rowGodown = row.godown ?? row.godownCode ?? row.yard ?? '—';
                const rowSku = row.sku ?? row.skuCode ?? '—';
                const physical = row.physical ?? row.physicalQty ?? '0';
                const damaged = row.damaged ?? row.damagedQty ?? '0';
                const reserved = row.reserved ?? row.reservedQty ?? '0';
                const available = row.available ?? row.availableQty ?? '0';
                const shortage = row.shortage ?? row.shortageQty ?? '0';
                const hasShortage = Number(shortage) > 0;
                return (
                  <tr key={`${rowGodown}-${rowSku}-${idx}`}>
                    <td><strong>{rowGodown}</strong></td>
                    <td><code>{rowSku}</code></td>
                    <td className="num-col tabular">{physical}</td>
                    <td className="num-col tabular">{damaged}</td>
                    <td className="num-col tabular">{reserved}</td>
                    <td className="num-col tabular"><strong>{available}</strong></td>
                    <td className="num-col tabular">
                      {hasShortage ? (
                        <span className="badge badge-error">{shortage}</span>
                      ) : (
                        shortage
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="kpi-grid">
        <form className="card" onSubmit={handleOpeningSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16 }}>Record opening stock</h2>
            <p className="page-subtitle">Seed an initial physical balance in the operational ledger.</p>
          </div>
          <div className="filter-bar">
            <label className="filter-group" style={{ flex: 1, minWidth: 110 }}>
              <span>Godown</span>
              <input
                className="input"
                required
                placeholder="A"
                value={opening.godown}
                onChange={(e) => setOpening((s) => ({ ...s, godown: e.target.value }))}
              />
            </label>
            <label className="filter-group" style={{ flex: 1, minWidth: 110 }}>
              <span>SKU</span>
              <input
                className="input"
                required
                placeholder="T12"
                value={opening.sku}
                onChange={(e) => setOpening((s) => ({ ...s, sku: e.target.value }))}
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
                placeholder="100"
                value={opening.qty}
                onChange={(e) => setOpening((s) => ({ ...s, qty: e.target.value }))}
              />
            </label>
            <label className="filter-group" style={{ width: 76 }}>
              <span>Unit</span>
              <input
                className="input"
                placeholder="MT"
                value={opening.unit}
                onChange={(e) => setOpening((s) => ({ ...s, unit: e.target.value }))}
              />
            </label>
          </div>
          <div className="filter-bar">
            <label className="filter-group" style={{ flex: 1 }}>
              <span>Note (optional)</span>
              <input
                className="input"
                placeholder="Initial yard count"
                value={opening.note}
                onChange={(e) => setOpening((s) => ({ ...s, note: e.target.value }))}
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={openingMutation.isPending}>
              {openingMutation.isPending ? 'Saving…' : 'Record stock'}
            </button>
          </div>
        </form>

        <form className="card" onSubmit={handlePoSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16 }}>Create purchase order</h2>
            <p className="page-subtitle">Draft an inbound supplier PO to receive stock against.</p>
          </div>
          <div className="filter-bar">
            <label className="filter-group" style={{ flex: 1, minWidth: 140 }}>
              <span>Supplier</span>
              <input
                className="input"
                required
                placeholder="SUP-01"
                value={po.supplier}
                onChange={(e) => setPo((s) => ({ ...s, supplier: e.target.value }))}
              />
            </label>
            <label className="filter-group" style={{ width: 96 }}>
              <span>Godown</span>
              <input
                className="input"
                required
                placeholder="A"
                value={po.godown}
                onChange={(e) => setPo((s) => ({ ...s, godown: e.target.value }))}
              />
            </label>
          </div>
          <div className="filter-bar">
            <label className="filter-group" style={{ flex: 1, minWidth: 110 }}>
              <span>SKU</span>
              <input
                className="input"
                required
                placeholder="T12"
                value={po.sku}
                onChange={(e) => setPo((s) => ({ ...s, sku: e.target.value }))}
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
                placeholder="50"
                value={po.qty}
                onChange={(e) => setPo((s) => ({ ...s, qty: e.target.value }))}
              />
            </label>
            <label className="filter-group" style={{ width: 76 }}>
              <span>Unit</span>
              <input
                className="input"
                placeholder="MT"
                value={po.unit}
                onChange={(e) => setPo((s) => ({ ...s, unit: e.target.value }))}
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={poMutation.isPending}>
              {poMutation.isPending ? 'Creating…' : 'Create PO'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
