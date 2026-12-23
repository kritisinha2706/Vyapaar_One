import { useQuery } from '@tanstack/react-query';
import { getDashboard } from '../api.js';
import { formatINR, formatIST } from '../utils.js';
import { StatePanel, renderApiFailure } from '../components/StatePanel.jsx';

export function OverviewView({ actor, token, company, onNavigate }) {
  const query = useQuery({
    queryKey: [actor, company, 'dashboard'],
    queryFn: ({ signal }) => getDashboard({ token, company, signal }),
    enabled: Boolean(actor && token && company),
  });

  if (query.isPending) {
    return <StatePanel title="Loading overview..." message={`Fetching snapshot for ${company}.`} />;
  }

  if (query.isError) {
    return renderApiFailure(query.error, {
      fallbackTitle: 'Could not load overview',
      onRetry: () => query.refetch(),
    });
  }

  const data = query.data;
  const { meta } = data;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Overview</h1>
          <p className="page-subtitle">
            Snapshot <strong>{meta.batch}</strong> · Source cutoff{' '}
            <span className="tabular">{formatIST(meta.cutoff)}</span>
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {query.isFetching && <span className="badge badge-primary">Refreshing…</span>}
          {meta.stale && <span className="badge badge-warning">Stale snapshot</span>}
          <button type="button" className="btn" onClick={() => query.refetch()}>
            Refresh
          </button>
        </div>
      </div>

      <section className="kpi-grid" aria-label="Sales and purchases">
        <article className="kpi-card">
          <div className="kpi-label">
            <span>Sales</span>
            <span className="badge badge-success">Period</span>
          </div>
          <div className="kpi-value tabular">{formatINR(data.sales)}</div>
          <div className="kpi-note">Business date {meta.date}</div>
        </article>

        <article className="kpi-card">
          <div className="kpi-label">
            <span>Purchases</span>
            <span className="badge badge-primary">Period</span>
          </div>
          <div className="kpi-value tabular">{formatINR(data.purchases)}</div>
          <div className="kpi-note">Business date {meta.date}</div>
        </article>
      </section>

      <section className="kpi-grid" aria-label="Receivables">
        <article className="kpi-card">
          <div className="kpi-label">
            <span>Outstanding</span>
            <span className="badge badge-primary">Open bills</span>
          </div>
          <div className="kpi-value tabular">{formatINR(data.outstanding)}</div>
          <div className="kpi-note">Total open balance across all bills.</div>
        </article>

        <article className="kpi-card kpi-error">
          <div className="kpi-label">
            <span>Overdue</span>
            <span className="badge badge-error">Past due</span>
          </div>
          <div className="kpi-value tabular">{formatINR(data.overdue)}</div>
          <div className="kpi-note">Subset of outstanding — never added to outstanding.</div>
        </article>
      </section>

      <section className="info-row" aria-label="Unknown due date">
        <div>
          <strong>Unknown due date</strong>
          <div className="kpi-note">
            Included in outstanding, excluded from overdue because due date is missing.
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span className="info-row-amount tabular">{formatINR(data.unknownDue)}</span>
          <button
            type="button"
            className="btn"
            onClick={() => onNavigate('parties', { party: 'D01', aging: 'unknown' })}
          >
            Inspect bills
          </button>
        </div>
      </section>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('stock')}>
          View stock
        </button>
        <button type="button" className="btn" onClick={() => onNavigate('parties', { party: 'D01' })}>
          View party bills
        </button>
        <button type="button" className="btn" onClick={() => onNavigate('sync')}>
          View sync history
        </button>
      </div>
    </>
  );
}
