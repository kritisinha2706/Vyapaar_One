import { Button } from './ui/Button.jsx';
import { Icon } from './ui/BrandMark.jsx';
import { ErrorState } from './ui/FeedbackStates.jsx';

export function StatePanel({ variant = 'info', title, message, requestId, action }) {
  return (
    <ErrorState
      variant={variant}
      title={title}
      message={message}
      requestId={requestId}
      action={action}
    />
  );
}

export function renderApiFailure(error, { fallbackTitle = 'Could not load data', onRetry } = {}) {
  const retryBtn = onRetry ? (
    <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
      <Icon name="refresh" className="text-label-lg" />
      <span>Retry</span>
    </Button>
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
