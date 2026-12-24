import { requestJson } from './api.js';

function companyQs(company) {
  return new URLSearchParams({ company }).toString();
}

export function fetchDispatches({ token, company, status, signal }) {
  const qs = new URLSearchParams({ company });
  if (status && status.trim()) qs.set('status', status.trim());
  return requestJson(`/v1/dispatches?${qs}`, { token, signal });
}

export function fetchInvoices({ token, company, signal }) {
  const qs = new URLSearchParams({ company });
  return requestJson(`/v1/invoices?${qs}`, { token, signal });
}

export function fetchPayments({ token, company, signal }) {
  const qs = new URLSearchParams({ company });
  return requestJson(`/v1/payments?${qs}`, { token, signal });
}

export function fetchPostingJobs({ token, company, state, signal }) {
  const qs = new URLSearchParams({ company });
  if (state && state.trim()) qs.set('state', state.trim());
  return requestJson(`/v1/posting-jobs?${qs}`, { token, signal });
}

export function approvePostingJob({ token, company, jobId, expectedVersion, idempotencyKey, signal }) {
  const safeId = encodeURIComponent(String(jobId).trim());
  const body = { company };
  if (expectedVersion != null) body.expectedVersion = expectedVersion;
  return requestJson(`/v1/posting-jobs/${safeId}/approve?${companyQs(company)}`, {
    method: 'POST',
    token,
    body,
    idempotencyKey,
    signal,
  });
}

export function reconcilePostingJob({
  token,
  company,
  jobId,
  expectedVersion,
  idempotencyKey,
  signal,
}) {
  const safeId = encodeURIComponent(String(jobId).trim());
  const body = { company };
  if (expectedVersion != null) body.expectedVersion = expectedVersion;
  return requestJson(`/v1/posting-jobs/${safeId}/reconcile?${companyQs(company)}`, {
    method: 'POST',
    token,
    body,
    idempotencyKey,
    signal,
  });
}
