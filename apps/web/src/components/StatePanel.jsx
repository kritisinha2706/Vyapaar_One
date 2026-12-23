export function StatePanel({ variant = 'info', title, message, requestId, action }) {
  const cls =
    variant === 'warning'
      ? 'state-panel state-warning'
      : variant === 'error'
        ? 'state-panel state-error'
        : variant === 'denied'
          ? 'state-panel state-denied'
          : 'state-panel';

  return (
    <div className={cls} role={variant === 'error' || variant === 'denied' ? 'alert' : 'status'}>
      <h2>{title}</h2>
      {message && <p>{message}</p>}
      {requestId && (
        <p style={{ fontSize: 12 }}>
          Request ID: <code>{requestId}</code>
        </p>
      )}
      {action}
    </div>
  );
}

export function renderApiFailure(error, { fallbackTitle = 'Could not load data', onRetry } = {}) {
  const retryBtn = onRetry ? (
    <button type="button" className="btn" onClick={onRetry}>
      Retry
    </button>
  ) : null;

  if (error?.status === 409 && error?.code === 'NO_SNAPSHOT') {
    return (
      <StatePanel
        variant="warning"
        title="Waiting for first import"
        message="No published snapshot is available for this company yet."
        requestId={error.requestId}
        action={retryBtn}
      />
    );
  }

  if (error?.status === 403) {
    return (
      <StatePanel
        variant="denied"
        title="Access denied"
        message={error.message || 'Your account does not have permission for this company.'}
        requestId={error.requestId}
      />
    );
  }

  if (error?.status === 401) {
    return (
      <StatePanel
        variant="denied"
        title="Sign-in required"
        message="The selected bearer token was rejected by the API."
        requestId={error.requestId}
      />
    );
  }

  return (
    <StatePanel
      variant="error"
      title={fallbackTitle}
      message={error?.message || 'An unexpected error occurred while contacting the API.'}
      requestId={error?.requestId}
      action={retryBtn}
    />
  );
}
