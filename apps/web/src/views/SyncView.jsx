import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getSyncStatus, getSyncAttempts } from '../api.js';
import { formatIST, formatFailureReason } from '../utils.js';
import { renderApiFailure } from '../components/StatePanel.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, ChartCard } from '../components/ui/BentoCard.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { Drawer, Toast } from '../components/ui/Overlays.jsx';
import { EmptyState, SkeletonLoader } from '../components/ui/FeedbackStates.jsx';

function statusTone(status) {
  if (status === 'published') return 'success';
  if (status === 'rejected' || status === 'failed') return 'danger';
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

  const isStale = Boolean(statusQuery.data?.meta?.stale);
  const lastAttemptNotPublished =
    statusQuery.data && statusQuery.data.lastAttempt !== 'published';

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="TallyPrime Sync Architecture & Health"
        subtitle={
          <>
            Last published snapshot and scoped import attempt history for <strong>{company}</strong>.
          </>
        }
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              statusQuery.refetch();
              attemptsQuery.refetch();
            }}
          >
            <Icon name="refresh" className="text-title-md" />
            <span>Refresh</span>
          </Button>
        }
      />

      {statusQuery.isPending ? (
        <SkeletonLoader rows={3} />
      ) : statusQuery.isError ? (
        renderApiFailure(statusQuery.error, {
          fallbackTitle: 'Could not load sync status',
          onRetry: () => statusQuery.refetch(),
        })
      ) : (
        <>
          {(isStale || lastAttemptNotPublished) && (
            <Toast
              tone="warning"
              title={
                isStale
                  ? 'Stale Data Warning: Snapshot cutoff has aged'
                  : 'Latest import attempt was not published'
              }
              message={`Overview totals continue to reflect the last successful snapshot (${statusQuery.data.meta.batch} · ${formatIST(statusQuery.data.meta.cutoff)}).`}
            />
          )}

          {/* 5-Stage Sync Pipeline Topology (SY01) */}
          <ChartCard
            colSpan="col-span-12"
            title="End-to-End TallyPrime Sync Pipeline"
            subtitle={`Batch ${statusQuery.data.meta.batch} · Cutoff ${formatIST(statusQuery.data.meta.cutoff)}`}
            icon="hub"
            action={
              <StatusBadge tone={isStale ? 'warning' : 'success'} dot>
                {isStale ? 'Stale' : 'Fresh'}
              </StatusBadge>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-sm">
              {[
                { icon: 'desktop_windows', title: '1. Office PC', sub: 'Tally Host', ok: true },
                { icon: 'database', title: '2. TallyPrime', sub: 'XML Source', ok: true },
                {
                  icon: isStale ? 'sync_problem' : 'sync',
                  title: '3. Connector',
                  sub: isStale ? 'Needs sync' : 'Connected',
                  ok: !isStale,
                },
                {
                  icon: 'cloud_done',
                  title: '4. VyaparOne API',
                  sub: `Last: ${statusQuery.data.lastAttempt}`,
                  ok: statusQuery.data.lastAttempt === 'published',
                },
                {
                  icon: 'language',
                  title: '5. Website',
                  sub: statusQuery.data.meta.batch,
                  ok: true,
                },
              ].map((stage) => (
                <div
                  key={stage.title}
                  className={`p-md rounded-card-sm border flex flex-col gap-xs ${
                    stage.ok
                      ? 'bg-success-tint/60 border-success/50 text-light-on-surface'
                      : 'bg-warning-tint border-warning text-light-on-surface'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Icon name={stage.icon} className="text-title-lg" />
                    <Icon
                      name={stage.ok ? 'check_circle' : 'schedule'}
                      className={`text-label-lg ${stage.ok ? 'text-success' : 'text-warning'}`}
                    />
                  </div>
                  <p className="font-label text-label-sm font-semibold mt-xs">{stage.title}</p>
                  <p className="font-mono text-mono-sm text-light-on-surface/80 truncate">{stage.sub}</p>
                </div>
              ))}
            </div>
          </ChartCard>

          <BentoGrid>
            <ChartCard
              colSpan="col-span-12 md:col-span-6"
              title="Phase 1 · Read-Only Imports"
              subtitle="Stock, Party & Ledger Snapshots"
              icon="download"
            >
              <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary">
                Connector pulls read-only XML snapshots from TallyPrime without modifying accounting vouchers.
              </p>
            </ChartCard>
            <ChartCard
              colSpan="col-span-12 md:col-span-6"
              title="Phase 2 · Authorized Posting"
              subtitle="Accountant-Approved Vouchers Only"
              icon="upload"
            >
              <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary">
                Only maker-checker approved jobs in Accounting are queued for TallyPrime voucher creation.
              </p>
            </ChartCard>
          </BentoGrid>
        </>
      )}

      <div className="flex flex-col gap-md">
        <h2 className="font-headline text-title-lg">Attempt history</h2>

        {attemptsQuery.isPending ? (
          <SkeletonLoader rows={5} />
        ) : attemptsQuery.isError ? (
          renderApiFailure(attemptsQuery.error, {
            fallbackTitle: 'Could not load sync attempts',
            onRetry: () => attemptsQuery.refetch(),
          })
        ) : (
          <DataTable
            columns={[
              {
                key: 'batch',
                label: 'Batch key',
                render: (item) => <strong className="font-mono text-mono-sm">{item.batch}</strong>,
              },
              { key: 'cutoff', label: 'Cutoff (IST)', render: (item) => formatIST(item.cutoff) },
              { key: 'date', label: 'Business date', render: (item) => item.date || '—' },
              { key: 'createdAt', label: 'Attempted (IST)', render: (item) => formatIST(item.createdAt) },
              {
                key: 'status',
                label: 'Status',
                render: (item) => <StatusBadge tone={statusTone(item.status)}>{item.status}</StatusBadge>,
              },
              {
                key: 'failureCode',
                label: 'Failure code',
                render: (item) =>
                  item.failureCode ? (
                    <code className="px-sm py-0.5 rounded-sm bg-danger-tint text-light-on-surface font-mono text-mono-sm">
                      {item.failureCode}
                    </code>
                  ) : (
                    '—'
                  ),
              },
            ]}
            rows={attempts}
            rowKey={(item) => `${item.batch}-${item.createdAt}`}
            selectedKey={selectedBatch}
            onRowClick={(item) => {
              const rowId = `${item.batch}-${item.createdAt}`;
              setSelectedBatch(selectedBatch === rowId ? null : rowId);
            }}
            emptyState={
              <EmptyState
                icon="history"
                title="No import attempts recorded"
                message="Import attempts for this company will appear here once submitted."
              />
            }
          />
        )}
      </div>

      <Drawer
        open={Boolean(selectedAttempt)}
        onClose={() => setSelectedBatch(null)}
        title={selectedAttempt ? `Attempt ${selectedAttempt.batch}` : 'Attempt Details'}
        subtitle={selectedAttempt ? formatIST(selectedAttempt.createdAt) : ''}
        footer={
          <Button variant="secondary" onClick={() => setSelectedBatch(null)}>
            Close
          </Button>
        }
      >
        {selectedAttempt && selectedAttempt.status !== 'published' && (
          <div className="flex flex-col gap-md">
            {(() => {
              const info = formatFailureReason(selectedAttempt.failureCode);
              return (
                <>
                  <StatusBadge tone="danger" icon="error">
                    {info.title}
                  </StatusBadge>
                  <p className="font-body text-body-md">{info.explanation}</p>
                  <div className="p-md rounded-card-sm bg-light-surface-secondary dark:bg-dark-surface-elevated text-body-md">
                    <strong>Impact:</strong> Overview totals still reflect the last successful snapshot
                    {statusQuery.data?.meta?.batch ? ` (${statusQuery.data.meta.batch}).` : '.'}
                  </div>
                  <div className="p-md rounded-card-sm bg-soft-mint/60 dark:bg-primary-emerald/30 text-body-md">
                    <strong>Next action:</strong> {info.nextAction}
                  </div>
                  {Array.isArray(selectedAttempt.issues) && selectedAttempt.issues.length > 0 && (
                    <ul className="list-disc pl-lg flex flex-col gap-xs font-mono text-mono-sm">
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
          </div>
        )}

        {selectedAttempt && selectedAttempt.status === 'published' && (
          <div className="flex flex-col gap-md">
            <StatusBadge tone="success" icon="check_circle">
              Published
            </StatusBadge>
            <p className="font-body text-body-md">
              Published at{' '}
              <span className="tabular-nums font-semibold">
                {formatIST(selectedAttempt.publishedAt || selectedAttempt.createdAt)}
              </span>
              .
            </p>
          </div>
        )}
      </Drawer>
    </div>
  );
}
