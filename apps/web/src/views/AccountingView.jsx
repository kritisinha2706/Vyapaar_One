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
import { StatePanel, renderApiFailure } from '../components/StatePanel.jsx';

const POSTING_STATE_TONE = {
  prepared: 'primary',
  reviewed: 'primary',
  submitted: 'warning',
  confirmed: 'success',
  unknown: 'warning',
  conflict: 'error',
  rejected: 'error',
};

function toList(data, key) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.[key])) return data[key];
  return [];
}

function PostingStateBadge({ state }) {
  const key = String(state || 'prepared').toLowerCase();
  const tone = POSTING_STATE_TONE[key] || 'primary';
  return <span className={`badge badge-${tone}`}>{key}</span>;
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
      const nextState = data?.postingJob?.state || data?.outcome || data?.state || data?.job?.state || 'reconciled';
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
    <>
      <div className="page-header">
        <div>
          <h1>Accounting · W02</h1>
          <p className="page-subtitle">
            Accountant matching desk &amp; posting queue · <strong>{company}</strong>
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {isRefreshing && <span className="badge badge-primary">Refreshing…</span>}
          <span className="badge badge-primary tabular">
            {invoices.length} invoice(s)
          </span>
        </div>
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

      {/* Panel 1: Verified dispatches */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16 }}>Verified dispatches</h2>
            <p className="page-subtitle">
              Weighbridge-verified trips ready to match against invoices.
            </p>
          </div>
          <span className="badge badge-success tabular">{verifiedDispatches.length} ready</span>
        </div>

        {dispatchesQuery.isPending ? (
          <StatePanel title="Loading dispatches..." message={`Fetching verified dispatches for ${company}.`} />
        ) : dispatchesQuery.isError ? (
          renderApiFailure(dispatchesQuery.error, {
            fallbackTitle: 'Could not load dispatches',
            onRetry: () => dispatchesQuery.refetch(),
          })
        ) : verifiedDispatches.length === 0 ? (
          <StatePanel
            title="No verified dispatches"
            message="Confirmed yard dispatches will appear here for matching."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Dispatch</th>
                  <th>Vehicle</th>
                  <th>Party</th>
                  <th className="num-col">Net (kg)</th>
                  <th>Status</th>
                  <th>Recorded</th>
                </tr>
              </thead>
              <tbody>
                {verifiedDispatches.map((d) => {
                  const id = d.id ?? d.dispatchId ?? d.number;
                  return (
                    <tr key={id}>
                      <td><strong>{d.number ?? d.dispatchNo ?? id}</strong></td>
                      <td>{d.vehicleNo ?? d.vehicle ?? '—'}</td>
                      <td>{d.party ?? d.partyCode ?? '—'}</td>
                      <td className="num-col tabular">{d.netKg ?? d.netWeightKg ?? '—'}</td>
                      <td>
                        <span className="badge badge-success">{d.status ?? d.state ?? 'verified'}</span>
                      </td>
                      <td>{formatIST(d.recordedAt ?? d.createdAt ?? d.dispatchedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Panel 2: Posting queue */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Posting queue</h2>
          <p className="page-subtitle">
            Maker-checker approvals for Tally postings. Uncertain writes require reconciliation — never blind retry.
          </p>
        </div>

        {postingJobsQuery.isPending ? (
          <StatePanel title="Loading posting queue..." message={`Fetching posting jobs for ${company}.`} />
        ) : postingJobsQuery.isError ? (
          renderApiFailure(postingJobsQuery.error, {
            fallbackTitle: 'Could not load posting queue',
            onRetry: () => postingJobsQuery.refetch(),
          })
        ) : postingJobs.length === 0 ? (
          <StatePanel
            title="Posting queue is empty"
            message="Prepared voucher posting jobs will appear here for review."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Voucher / Ref</th>
                  <th>Prepared by</th>
                  <th className="num-col">Amount (INR)</th>
                  <th>State</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {postingJobs.map((job) => {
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
                    <tr key={id}>
                      <td><strong>{jobRef}</strong></td>
                      <td>{job.correlationRef ?? job.voucherRef ?? job.reference ?? job.invoiceId ?? '—'}</td>
                      <td>{preparedBy ?? '—'}</td>
                      <td className="num-col tabular">
                        <strong>{formatINR(job.amount ?? job.totalInr ?? job.amountInr)}</strong>
                      </td>
                      <td>
                        <PostingStateBadge state={stateKey} />
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                          {canApprove && (
                            <>
                              <button
                                type="button"
                                className="btn btn-primary"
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
                              </button>
                              {isMaker && (
                                <span style={{ fontSize: 12, color: 'var(--warning)' }}>
                                  Maker cannot self-approve
                                </span>
                              )}
                            </>
                          )}
                          {needsVerify && (
                            <button
                              type="button"
                              className="btn"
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
                            </button>
                          )}
                          {!canApprove && !needsVerify && (
                            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>—</span>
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
      </section>

      {/* Panel 3: Payments & unapplied remainder */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Payments</h2>
          <p className="page-subtitle">
            Incoming receipts and unapplied remainder awaiting invoice allocation.
          </p>
        </div>

        {paymentsQuery.isPending ? (
          <StatePanel title="Loading payments..." message={`Fetching payments for ${company}.`} />
        ) : paymentsQuery.isError ? (
          renderApiFailure(paymentsQuery.error, {
            fallbackTitle: 'Could not load payments',
            onRetry: () => paymentsQuery.refetch(),
          })
        ) : payments.length === 0 ? (
          <StatePanel
            title="No payments recorded"
            message="Recorded receipts and unapplied balances will appear here."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Payment</th>
                  <th>Party</th>
                  <th className="num-col">Amount (INR)</th>
                  <th className="num-col">Applied (INR)</th>
                  <th className="num-col">Unapplied remainder</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => {
                  const id = p.id ?? p.paymentId ?? p.reference;
                  const unapplied = computeUnapplied(p);
                  const hasRemainder =
                    unapplied != null &&
                    !String(unapplied).trim().startsWith('-') &&
                    /[1-9]/.test(String(unapplied));
                  return (
                    <tr key={id}>
                      <td><strong>{p.reference ?? p.number ?? id}</strong></td>
                      <td>{p.party ?? p.partyCode ?? '—'}</td>
                      <td className="num-col tabular">{formatINR(p.amount ?? p.amountInr)}</td>
                      <td className="num-col tabular">{formatINR(p.allocatedAmount ?? p.applied ?? p.appliedAmount ?? '0.00')}</td>
                      <td className="num-col tabular">
                        <strong style={hasRemainder ? { color: 'var(--warning)' } : undefined}>
                          {formatINR(unapplied)}
                        </strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {/* Panel 4: Invoices */}
      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 16 }}>Invoices</h2>
            <p className="page-subtitle">
              Issued and linked sales invoices for this company.
            </p>
          </div>
          <span className="badge badge-primary tabular">{invoices.length} total</span>
        </div>

        {invoicesQuery.isPending ? (
          <StatePanel title="Loading invoices..." message={`Fetching invoices for ${company}.`} />
        ) : invoicesQuery.isError ? (
          renderApiFailure(invoicesQuery.error, {
            fallbackTitle: 'Could not load invoices',
            onRetry: () => invoicesQuery.refetch(),
          })
        ) : invoices.length === 0 ? (
          <StatePanel
            title="No invoices recorded"
            message="Created invoices will appear here for matching and payment allocation."
          />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Party</th>
                  <th className="num-col">Amount (INR)</th>
                  <th className="num-col">Open (INR)</th>
                  <th>Status</th>
                  <th>Issued</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => {
                  const id = inv.id ?? inv.invoiceId ?? inv.number;
                  const invStatus = String(inv.status ?? inv.state ?? 'issued').toLowerCase();
                  const tone =
                    invStatus === 'paid' || invStatus === 'posted'
                      ? 'success'
                      : invStatus === 'cancelled' || invStatus === 'void'
                        ? 'error'
                        : 'primary';
                  return (
                    <tr key={id}>
                      <td><strong>{inv.number ?? inv.invoiceNo ?? id}</strong></td>
                      <td>{inv.party ?? inv.partyCode ?? '—'}</td>
                      <td className="num-col tabular">{formatINR(inv.amount ?? inv.totalInr ?? inv.totalAmount)}</td>
                      <td className="num-col tabular"><strong>{formatINR(inv.outstandingAmount ?? inv.open ?? inv.openAmount ?? inv.balance)}</strong></td>
                      <td>
                        <span className={`badge badge-${tone}`}>{invStatus}</span>
                      </td>
                      <td>{formatIST(inv.issuedAt ?? inv.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
