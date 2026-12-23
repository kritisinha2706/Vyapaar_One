import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getSyncStatus, getSyncAttempts } from '../api.js';
import { formatIST, formatFailureReason } from '../utils.js';
import { StatePanel, renderApiFailure } from '../components/StatePanel.jsx';

function statusTone(status) {
  if (status === 'published') return 'success';
  if (status === 'rejected' || status === 'failed') return 'error';
  return 'warning';
}

export function SyncView({ actor, token, company }) {
  const [selectedBatch, setSelectedBatch] = useState(null);

  const statusQuery = useQuery({
    queryKey: [actor, company, 'sync-status'],
    queryFn: ({ signal }) => getSyncStatus({ token, company, signal }),
    enabled: Boolean(actor && token && company),
  });

  const attemptsQuery = useQuery({
    queryKey: [actor, company, 'sync-attempts'],
    queryFn: ({ signal }) => getSyncAttempts({ token, company, signal }),
    enabled: Boolean(actor && token && company),
  });

  const attempts = attemptsQuery.data?.items ?? [];
  const selectedAttempt =
    attempts.find((a) => `${a.batch}-${a.createdAt}` === selectedBatch) ?? null;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Sync</h1>
          <p className="page-subtitle">
            Last published snapshot and scoped import attempt history for <strong>{company}</strong>.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            statusQuery.refetch();
            attemptsQuery.refetch();
          }}
        >
          Refresh
        </button>
      </div>

      {statusQuery.isPending ? (
        <StatePanel title="Loading sync status..." />
      ) : statusQuery.isError ? (
        renderApiFailure(statusQuery.error, {
          fallbackTitle: 'Could not load sync status',
          onRetry: () => statusQuery.refetch(),
        })
      ) : (
        <section className="card">
          <div className="meta-grid">
            <div className="meta-item">
              <span className="meta-item-label">Last published batch</span>
              <span className="meta-item-value">{statusQuery.data.meta.batch}</span>
            </div>
            <div className="meta-item">
              <span className="meta-item-label">Source cutoff (IST)</span>
              <span className="meta-item-value tabular">
                {formatIST(statusQuery.data.meta.cutoff)}
              </span>
            </div>
            <div className="meta-item">
              <span className="meta-item-label">Last attempt</span>
              <span className="meta-item-value">
                <span className={`badge badge-${statusTone(statusQuery.data.lastAttempt)}`}>
                  {statusQuery.data.lastAttempt}
                </span>
              </span>
            </div>
            <div className="meta-item">
              <span className="meta-item-label">Freshness</span>
              <span className="meta-item-value">
                {statusQuery.data.meta.stale ? (
                  <span className="badge badge-warning">Stale</span>
                ) : (
                  <span className="badge badge-success">Fresh</span>
                )}
              </span>
            </div>
          </div>
          {statusQuery.data.lastAttempt !== 'published' && (
            <p style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--warning)' }}>
              The latest import attempt was not published. Overview totals still reflect the last
              successful snapshot (<strong>{statusQuery.data.meta.batch}</strong>).
            </p>
          )}
        </section>
      )}

      <h2 style={{ margin: '6px 0 0', fontSize: 16 }}>Attempt history</h2>

      {attemptsQuery.isPending ? (
        <StatePanel title="Loading attempt history..." />
      ) : attemptsQuery.isError ? (
        renderApiFailure(attemptsQuery.error, {
          fallbackTitle: 'Could not load sync attempts',
          onRetry: () => attemptsQuery.refetch(),
        })
      ) : attempts.length === 0 ? (
        <StatePanel
          title="No import attempts recorded"
          message="Import attempts for this company will appear here once submitted."
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Batch key</th>
                <th>Cutoff (IST)</th>
                <th>Business date</th>
                <th>Attempted (IST)</th>
                <th>Status</th>
                <th>Failure code</th>
              </tr>
            </thead>
            <tbody>
              {attempts.map((item) => {
                const rowId = `${item.batch}-${item.createdAt}`;
                const isSelected = selectedBatch === rowId;
                return (
                  <tr
                    key={rowId}
                    tabIndex={0}
                    role="button"
                    aria-pressed={isSelected}
                    className={`row-clickable${isSelected ? ' row-selected' : ''}`}
                    onClick={() => setSelectedBatch(isSelected ? null : rowId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedBatch(isSelected ? null : rowId);
                      }
                    }}
                  >
                    <td><strong>{item.batch}</strong></td>
                    <td className="tabular">{formatIST(item.cutoff)}</td>
                    <td className="tabular">{item.date || '—'}</td>
                    <td className="tabular">{formatIST(item.createdAt)}</td>
                    <td>
                      <span className={`badge badge-${statusTone(item.status)}`}>
                        {item.status}
                      </span>
                    </td>
                    <td>{item.failureCode ? <code>{item.failureCode}</code> : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedAttempt && selectedAttempt.status !== 'published' && (
        <section className="detail-panel" aria-label="Failed attempt details">
          {(() => {
            const info = formatFailureReason(selectedAttempt.failureCode);
            return (
              <>
                <h3>
                  {selectedAttempt.batch} · {info.title}
                </h3>
                <p style={{ margin: 0 }}>{info.explanation}</p>
                <p style={{ margin: 0, fontSize: 13 }}>
                  <strong>Impact:</strong> Overview totals still reflect the last successful
                  snapshot
                  {statusQuery.data?.meta?.batch
                    ? ` (${statusQuery.data.meta.batch}).`
                    : '.'}
                </p>
                <p style={{ margin: 0, fontSize: 13 }}>
                  <strong>Next action:</strong> {info.nextAction}
                </p>
                {Array.isArray(selectedAttempt.issues) && selectedAttempt.issues.length > 0 && (
                  <ul className="detail-list">
                    {selectedAttempt.issues.map((issue, idx) => (
                      <li key={idx}>
                        {typeof issue === 'string'
                          ? issue
                          : `${issue.path || issue.field || 'issue'}: ${issue.message || issue.code || JSON.stringify(issue)}`}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            );
          })()}
        </section>
      )}

      {selectedAttempt && selectedAttempt.status === 'published' && (
        <section className="detail-panel detail-panel-ok" aria-label="Published attempt details">
          <h3>{selectedAttempt.batch} · Published</h3>
          <p style={{ margin: 0, fontSize: 13 }}>
            Published at <span className="tabular">{formatIST(selectedAttempt.publishedAt || selectedAttempt.createdAt)}</span>.
          </p>
        </section>
      )}
    </>
  );
}
