import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  approvePostingJob,
  fetchDispatches,
  fetchInvoices,
  fetchPayments,
  fetchPostingJobs,
  reconcilePostingJob,
} from '../financeApi.js';
import { formatINR, formatIST } from '../utils.js';
import { renderApiFailure } from '../components/StatePanel.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, ChartCard, MetricCard } from '../components/ui/BentoCard.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';
import { DataTable } from '../components/ui/DataTable.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { Toast } from '../components/ui/Overlays.jsx';
import { EmptyState, SkeletonLoader } from '../components/ui/FeedbackStates.jsx';

const POSTING_STATE_TONE = {
  prepared: 'primary',
  reviewed: 'primary',
  submitted: 'warning',
  confirmed: 'success',
  unknown: 'warning',
  conflict: 'danger',
  rejected: 'danger',
};

function toList(data, key) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.[key])) return data[key];
  return [];
}

function parseDecimal(val) {
  if (val == null) return null;
  const raw = String(val).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match) return null;
  return { neg: match[1] === '-', intPart: match[2], fracPart: match[3] || '' };
}

function computeUnapplied(payment) {
  if (payment.unapplied != null) return payment.unapplied;
  if (payment.unappliedAmount != null) return payment.unappliedAmount;
  if (payment.remainder != null) return payment.remainder;
  const amount = parseDecimal(payment.amount ?? payment.amountInr);
  const applied = parseDecimal(payment.allocatedAmount ?? payment.applied ?? payment.appliedAmount ?? '0');
  if (!amount || !applied) return null;
  const scale = Math.max(2, amount.fracPart.length, applied.fracPart.length);
  const toScaled = (p) => {
    const n = BigInt(p.intPart + p.fracPart.padEnd(scale, '0'));
    return p.neg ? -n : n;
  };
  const diff = toScaled(amount) - toScaled(applied);
  const neg = diff < 0n;
  const abs = neg ? -diff : diff;
  const digits = abs.toString().padStart(scale + 1, '0');
  const intStr = digits.slice(0, digits.length - scale);
  const fracStr = digits.slice(digits.length - scale);
  return `${neg ? '-' : ''}${intStr}.${fracStr}`;
}

export function AccountingView({ actor, token, company }) {
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState(null);

  const authToken = token || actor;
  const enabled = Boolean(actor && authToken && company);

  const dispatchesQuery = useQuery({
    queryKey: [actor, company, 'finance-dispatches'],
    queryFn: ({ signal }) => fetchDispatches({ token: authToken, company, signal }),
    enabled,
  });

  const invoicesQuery = useQuery({
    queryKey: [actor, company, 'finance-invoices'],
    queryFn: ({ signal }) => fetchInvoices({ token: authToken, company, signal }),
    enabled,
  });

  const paymentsQuery = useQuery({
    queryKey: [actor, company, 'finance-payments'],
    queryFn: ({ signal }) => fetchPayments({ token: authToken, company, signal }),
    enabled,
  });

  const postingJobsQuery = useQuery({
    queryKey: [actor, company, 'finance-posting-jobs'],
    queryFn: ({ signal }) => fetchPostingJobs({ token: authToken, company, signal }),
    enabled,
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

  const approveMutation = useMutation({
    mutationFn: ({ jobId, expectedVersion }) =>
      approvePostingJob({ token: authToken, company, jobId, expectedVersion }),
    onSuccess: (_data, vars) => {
      setFeedback({
        tone: 'success',
        title: 'Posting approved',
        message: `Job ${vars.jobId} approved and ready for Tally submission.`,
      });
      queryClient.invalidateQueries({ queryKey: [actor, company, 'finance-posting-jobs'] });
      queryClient.invalidateQueries({ queryKey: [actor, company, 'finance-invoices'] });
    },
    onError: (err) => showError('Approve posting', err),
  });

  const reconcileMutation = useMutation({
    mutationFn: ({ jobId, expectedVersion }) =>
      reconcilePostingJob({ token: authToken, company, jobId, expectedVersion }),
    onSuccess: (data, vars) => {
      const nextState =
        data?.postingJob?.state || data?.outcome || data?.state || data?.job?.state || 'reconciled';
      setFeedback({
        tone: 'success',
        title: 'Posting verified',
        message: `Job ${vars.jobId} reconciled — current state: ${nextState}.`,
      });
      queryClient.invalidateQueries({ queryKey: [actor, company, 'finance-posting-jobs'] });
    },
    onError: (err) => showError('Verify posting', err),
  });

  const dispatches = toList(dispatchesQuery.data, 'dispatches');
  const invoices = toList(invoicesQuery.data, 'invoices');
  const payments = toList(paymentsQuery.data, 'payments');
  const postingJobs = toList(postingJobsQuery.data, 'postingJobs');

  const verifiedDispatches = dispatches.filter((d) => {
    const s = String(d.status || d.state || '').toLowerCase();
    return (
      s === 'verified' ||
      s === 'confirmed' ||
      s === 'dispatched' ||
      s === 'ready' ||
      s === 'delivered' ||
      s === 'partially_delivered' ||
      s === 'disputed'
    );
  });

  const anyActionPending = approveMutation.isPending || reconcileMutation.isPending;

  const isRefreshing =
    (dispatchesQuery.isFetching && !dispatchesQuery.isPending) ||
    (invoicesQuery.isFetching && !invoicesQuery.isPending) ||
    (postingJobsQuery.isFetching && !postingJobsQuery.isPending) ||
    (paymentsQuery.isFetching && !paymentsQuery.isPending);

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Accounting · Matching & Posting Desk"
        subtitle={
          <>
            Verified dispatches, maker-checker Tally posting queue, payments &amp; invoices ·{' '}
            <strong>{company}</strong>
          </>
        }
        badge={
          <div className="flex items-center gap-xs">
            {isRefreshing && <StatusBadge tone="primary">Refreshing…</StatusBadge>}
            <StatusBadge tone="primary">{invoices.length} invoice(s)</StatusBadge>
          </div>
        }
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              dispatchesQuery.refetch();
              invoicesQuery.refetch();
              paymentsQuery.refetch();
              postingJobsQuery.refetch();
            }}
          >
            <Icon name="refresh" className="text-title-md" />
            <span>Refresh All</span>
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

      <BentoGrid>
        <MetricCard
          variant="hero"
          colSpan="col-span-12 lg:col-span-4"
          label="Posting Queue"
          value={`${postingJobs.length} Jobs`}
          subtext="Maker-checker controlled Tally vouchers"
          icon="approval"
        />
        <MetricCard
          colSpan="col-span-6 lg:col-span-3"
          label="Verified Dispatches"
          value={String(verifiedDispatches.length)}
          subtext="Ready to match"
          icon="local_shipping"
        />
        <MetricCard
          colSpan="col-span-6 lg:col-span-2"
          label="Invoices"
          value={String(invoices.length)}
          subtext="Sales register"
          icon="description"
        />
        <MetricCard
          colSpan="col-span-12 lg:col-span-3"
          label="Payments"
          value={String(payments.length)}
          subtext="Receipts & allocations"
          icon="payments"
        />
      </BentoGrid>

      {/* Panel 1: Verified dispatches */}
      <ChartCard
        colSpan="col-span-12"
        title="Verified dispatches"
        subtitle="Weighbridge-verified trips ready to match against invoices."
        icon="local_shipping"
        action={<StatusBadge tone="success">{verifiedDispatches.length} ready</StatusBadge>}
      >
        {dispatchesQuery.isPending ? (
          <SkeletonLoader rows={3} />
        ) : dispatchesQuery.isError ? (
          renderApiFailure(dispatchesQuery.error, {
            fallbackTitle: 'Could not load dispatches',
            onRetry: () => dispatchesQuery.refetch(),
          })
        ) : (
          <DataTable
            columns={[
              {
                key: 'dispatch',
                label: 'Dispatch',
                render: (d) => <strong className="font-mono text-mono-sm">{d.number ?? d.dispatchNo ?? d.id ?? d.dispatchId}</strong>,
              },
              { key: 'vehicle', label: 'Vehicle', render: (d) => d.vehicleNo ?? d.vehicle ?? '—' },
              { key: 'party', label: 'Party', render: (d) => d.party ?? d.partyCode ?? '—' },
              { key: 'netKg', label: 'Net (kg)', align: 'right', render: (d) => d.netKg ?? d.netWeightKg ?? '—' },
              {
                key: 'status',
                label: 'Status',
                render: (d) => <StatusBadge tone="success">{d.status ?? d.state ?? 'verified'}</StatusBadge>,
              },
              {
                key: 'recorded',
                label: 'Recorded',
                render: (d) => formatIST(d.recordedAt ?? d.createdAt ?? d.dispatchedAt),
              },
            ]}
            rows={verifiedDispatches}
            rowKey={(d) => d.id ?? d.dispatchId ?? d.number}
            emptyState={
              <EmptyState
                icon="local_shipping"
                title="No verified dispatches"
                message="Confirmed yard dispatches will appear here for matching."
              />
            }
          />
        )}
      </ChartCard>

      {/* Panel 2: Posting queue */}
      <ChartCard
        colSpan="col-span-12"
        title="Posting queue"
        subtitle="Maker-checker approvals for Tally postings. Uncertain writes require reconciliation — never blind retry."
        icon="task_alt"
      >
        {postingJobsQuery.isPending ? (
          <SkeletonLoader rows={3} />
        ) : postingJobsQuery.isError ? (
          renderApiFailure(postingJobsQuery.error, {
            fallbackTitle: 'Could not load posting queue',
            onRetry: () => postingJobsQuery.refetch(),
          })
        ) : (
          <DataTable
            columns={[
              {
                key: 'job',
                label: 'Job',
                render: (job) => <strong className="font-mono text-mono-sm">{job.number ?? job.id ?? job.jobId}</strong>,
              },
              {
                key: 'ref',
                label: 'Voucher / Ref',
                render: (job) => job.correlationRef ?? job.voucherRef ?? job.reference ?? job.invoiceId ?? '—',
              },
              {
                key: 'preparedBy',
                label: 'Prepared by',
                render: (job) => job.preparedBy ?? job.maker ?? '—',
              },
              {
                key: 'amount',
                label: 'Amount (INR)',
                align: 'right',
                render: (job) => <strong>{formatINR(job.amount ?? job.totalInr ?? job.amountInr)}</strong>,
              },
              {
                key: 'state',
                label: 'State',
                render: (job) => {
                  const key = String(job.state ?? job.status ?? 'prepared').toLowerCase();
                  return <StatusBadge tone={POSTING_STATE_TONE[key] || 'primary'}>{key}</StatusBadge>;
                },
              },
              {
                key: 'actions',
                label: 'Actions',
                render: (job) => {
                  const id = job.id ?? job.jobId;
                  const jobRef = job.number ?? id;
                  const stateKey = String(job.state ?? job.status ?? 'prepared').toLowerCase();
                  const preparedBy = job.preparedBy ?? job.maker ?? null;
                  const preparedBySubject = job.preparedBySubject ?? job.preparedBy ?? null;
                  const currentActor = actor ? String(actor).trim() : '';
                  const isMaker = Boolean(
                    currentActor &&
                      ((preparedBy && currentActor === preparedBy) ||
                        (preparedBySubject && currentActor === preparedBySubject))
                  );
                  const canApprove = stateKey === 'prepared';
                  const needsVerify = stateKey === 'unknown' || stateKey === 'submitted';

                  return (
                    <div className="flex flex-wrap items-center gap-xs">
                      {canApprove && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            aria-label={`Approve posting job ${jobRef}`}
                            disabled={anyActionPending || isMaker}
                            onClick={() => {
                              setFeedback(null);
                              approveMutation.mutate({
                                jobId: id,
                                expectedVersion: job.version ?? job.expectedVersion,
                              });
                            }}
                          >
                            Approve
                          </Button>
                          {isMaker && (
                            <span className="font-label text-label-sm text-warning">
                              Maker cannot self-approve
                            </span>
                          )}
                        </>
                      )}
                      {needsVerify && (
                        <Button
                          size="sm"
                          variant="secondary"
                          aria-label={`Verify posting job ${jobRef}`}
                          disabled={anyActionPending}
                          onClick={() => {
                            setFeedback(null);
                            reconcileMutation.mutate({
                              jobId: id,
                              expectedVersion: job.version ?? job.expectedVersion,
                            });
                          }}
                        >
                          Verify posting
                        </Button>
                      )}
                      {!canApprove && !needsVerify && (
                        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
                          —
                        </span>
                      )}
                    </div>
                  );
                },
              },
            ]}
            rows={postingJobs}
            rowKey={(job) => job.id ?? job.jobId}
            emptyState={
              <EmptyState
                icon="task_alt"
                title="Posting queue is empty"
                message="Prepared voucher posting jobs will appear here for review."
              />
            }
          />
        )}
      </ChartCard>

      {/* Panel 3 & 4: Payments & Invoices */}
      <ChartCard
        colSpan="col-span-12"
        title="Payments"
        subtitle="Incoming receipts and unapplied remainder awaiting invoice allocation."
        icon="payments"
      >
        {paymentsQuery.isPending ? (
          <SkeletonLoader rows={3} />
        ) : paymentsQuery.isError ? (
          renderApiFailure(paymentsQuery.error, {
            fallbackTitle: 'Could not load payments',
            onRetry: () => paymentsQuery.refetch(),
          })
        ) : (
          <DataTable
            columns={[
              {
                key: 'payment',
                label: 'Payment',
                render: (p) => <strong className="font-mono text-mono-sm">{p.reference ?? p.number ?? p.id ?? p.paymentId}</strong>,
              },
              { key: 'party', label: 'Party', render: (p) => p.party ?? p.partyCode ?? '—' },
              { key: 'amount', label: 'Amount (INR)', align: 'right', render: (p) => formatINR(p.amount ?? p.amountInr) },
              {
                key: 'applied',
                label: 'Applied (INR)',
                align: 'right',
                render: (p) => formatINR(p.allocatedAmount ?? p.applied ?? p.appliedAmount ?? '0.00'),
              },
              {
                key: 'unapplied',
                label: 'Unapplied remainder',
                align: 'right',
                render: (p) => {
                  const unapplied = computeUnapplied(p);
                  const hasRemainder =
                    unapplied != null &&
                    !String(unapplied).trim().startsWith('-') &&
                    /[1-9]/.test(String(unapplied));
                  return (
                    <strong className={hasRemainder ? 'text-warning' : ''}>
                      {formatINR(unapplied)}
                    </strong>
                  );
                },
              },
            ]}
            rows={payments}
            rowKey={(p) => p.id ?? p.paymentId ?? p.reference}
            emptyState={
              <EmptyState
                icon="payments"
                title="No payments recorded"
                message="Recorded receipts and unapplied balances will appear here."
              />
            }
          />
        )}
      </ChartCard>

      <ChartCard
        colSpan="col-span-12"
        title="Invoices"
        subtitle="Issued and linked sales invoices for this company."
        icon="description"
        action={<StatusBadge tone="primary">{invoices.length} total</StatusBadge>}
      >
        {invoicesQuery.isPending ? (
          <SkeletonLoader rows={3} />
        ) : invoicesQuery.isError ? (
          renderApiFailure(invoicesQuery.error, {
            fallbackTitle: 'Could not load invoices',
            onRetry: () => invoicesQuery.refetch(),
          })
        ) : (
          <DataTable
            columns={[
              {
                key: 'invoice',
                label: 'Invoice',
                render: (inv) => <strong className="font-mono text-mono-sm">{inv.number ?? inv.invoiceNo ?? inv.id ?? inv.invoiceId}</strong>,
              },
              { key: 'party', label: 'Party', render: (inv) => inv.party ?? inv.partyCode ?? '—' },
              {
                key: 'amount',
                label: 'Amount (INR)',
                align: 'right',
                render: (inv) => formatINR(inv.amount ?? inv.totalInr ?? inv.totalAmount),
              },
              {
                key: 'open',
                label: 'Open (INR)',
                align: 'right',
                render: (inv) => (
                  <strong>{formatINR(inv.outstandingAmount ?? inv.open ?? inv.openAmount ?? inv.balance)}</strong>
                ),
              },
              {
                key: 'status',
                label: 'Status',
                render: (inv) => {
                  const invStatus = String(inv.status ?? inv.state ?? 'issued').toLowerCase();
                  const tone =
                    invStatus === 'paid' || invStatus === 'posted'
                      ? 'success'
                      : invStatus === 'cancelled' || invStatus === 'void'
                        ? 'danger'
                        : 'primary';
                  return <StatusBadge tone={tone}>{invStatus}</StatusBadge>;
                },
              },
              {
                key: 'issued',
                label: 'Issued',
                render: (inv) => formatIST(inv.issuedAt ?? inv.createdAt),
              },
            ]}
            rows={invoices}
            rowKey={(inv) => inv.id ?? inv.invoiceId ?? inv.number}
            emptyState={
              <EmptyState
                icon="description"
                title="No invoices recorded"
                message="Created invoices will appear here for matching and payment allocation."
              />
            }
          />
        )}
      </ChartCard>
    </div>
  );
}
