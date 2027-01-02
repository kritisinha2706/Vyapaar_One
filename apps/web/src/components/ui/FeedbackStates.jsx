import { Button } from './Button.jsx';
import { Icon } from './BrandMark.jsx';

export function SkeletonLoader({ rows = 4, className = '' }) {
  return (
    <div
      className={`bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-xl flex flex-col gap-md ${className}`}
      aria-busy="true"
      aria-label="Loading content"
    >
      <div className="h-5 w-48 rounded-sm bg-light-surface-secondary dark:bg-dark-surface-elevated animate-pulse" />
      <div className="flex flex-col gap-sm">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="h-10 w-full rounded-control bg-light-surface-secondary dark:bg-dark-surface-elevated animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ icon = 'inbox', title, message, action }) {
  return (
    <div className="bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-2xl flex flex-col items-center justify-center text-center gap-md">
      <span className="w-12 h-12 rounded-card-sm bg-light-surface-secondary dark:bg-dark-surface-elevated text-light-text-secondary dark:text-dark-text-secondary flex items-center justify-center">
        <Icon name={icon} className="text-headline-md" />
      </span>
      <div className="max-w-md">
        <h3 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
          {title}
        </h3>
        {message && (
          <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary mt-xs">
            {message}
          </p>
        )}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({
  variant = 'error',
  title,
  message,
  requestId,
  onRetry,
  action,
}) {
  const styles =
    variant === 'warning'
      ? 'bg-warning-tint border-warning text-light-on-surface'
      : variant === 'denied' || variant === 'error'
        ? 'bg-danger-tint border-danger text-light-on-surface'
        : 'bg-info-tint border-info text-light-on-surface';

  const iconName =
    variant === 'warning'
      ? 'schedule'
      : variant === 'denied'
        ? 'lock'
        : variant === 'error'
          ? 'error_outline'
          : 'info';

  return (
    <div
      role={variant === 'error' || variant === 'denied' ? 'alert' : 'status'}
      className={`rounded-card border p-xl flex flex-col gap-md ${styles}`}
    >
      <div className="flex items-start gap-md">
        <Icon name={iconName} className="text-headline-md shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <h2 className="font-headline text-title-lg text-light-on-surface">{title}</h2>
          {message && <p className="font-body text-body-md text-light-on-surface/90 mt-xs">{message}</p>}
          {requestId && (
            <p className="font-mono text-mono-sm text-light-on-surface/80 mt-xs">
              Request ID: <code>{requestId}</code>
            </p>
          )}
        </div>
      </div>
      {(action || onRetry) && (
        <div className="flex flex-wrap gap-sm">
          {action}
          {!action && onRetry && (
            <Button variant="secondary" size="sm" onClick={onRetry}>
              <Icon name="refresh" className="text-label-lg" />
              <span>Retry</span>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
