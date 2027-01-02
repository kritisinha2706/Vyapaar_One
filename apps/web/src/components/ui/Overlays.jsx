import { useEffect } from 'react';
import { Button } from './Button.jsx';
import { Icon } from './BrandMark.jsx';

export function Modal({ open, onClose, title, subtitle, children, footer, maxWidth = 'max-w-lg' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-base bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`w-full ${maxWidth} bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card shadow-xl flex flex-col max-h-[90vh] overflow-hidden`}
      >
        <header className="px-xl py-base border-b border-light-border dark:border-dark-border flex items-start justify-between gap-base">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              {title}
            </h2>
            {subtitle && (
              <p className="font-body text-label-sm text-light-text-secondary dark:text-dark-text-secondary mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
          <Button size="icon" variant="ghost" aria-label="Close modal" onClick={onClose}>
            <Icon name="close" className="text-title-lg" />
          </Button>
        </header>
        <div className="p-xl overflow-y-auto flex-1">{children}</div>
        {footer && (
          <footer className="px-xl py-base border-t border-light-border dark:border-dark-border flex flex-wrap items-center justify-end gap-sm bg-light-surface-secondary/50 dark:bg-dark-surface-elevated/50">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, title, subtitle, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/50"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex-1" onClick={onClose} aria-hidden="true" />
      <aside className="w-full max-w-md bg-light-surface dark:bg-dark-surface border-l border-light-border dark:border-dark-border h-full flex flex-col shadow-xl">
        <header className="px-xl py-base border-b border-light-border dark:border-dark-border flex items-start justify-between gap-base">
          <div>
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              {title}
            </h2>
            {subtitle && (
              <p className="font-body text-label-sm text-light-text-secondary dark:text-dark-text-secondary mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
          <Button size="icon" variant="ghost" aria-label="Close drawer" onClick={onClose}>
            <Icon name="close" className="text-title-lg" />
          </Button>
        </header>
        <div className="p-xl overflow-y-auto flex-1">{children}</div>
        {footer && (
          <footer className="px-xl py-base border-t border-light-border dark:border-dark-border flex flex-wrap items-center justify-end gap-sm">
            {footer}
          </footer>
        )}
      </aside>
    </div>
  );
}

export function ConfirmationDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  loading = false,
  children,
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={variant} onClick={onConfirm} disabled={loading}>
            {loading ? 'Processing…' : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-md">
        {message && (
          <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary">
            {message}
          </p>
        )}
        {children}
      </div>
    </Modal>
  );
}

export function Toast({ tone = 'info', title, message, requestId, onDismiss }) {
  const toneStyles = {
    success: 'bg-success-tint border-success text-light-on-surface',
    warning: 'bg-warning-tint border-warning text-light-on-surface',
    error: 'bg-danger-tint border-danger text-light-on-surface',
    info: 'bg-info-tint border-info text-light-on-surface',
  };
  const iconName =
    tone === 'success'
      ? 'check_circle'
      : tone === 'warning'
        ? 'warning'
        : tone === 'error'
          ? 'error'
          : 'info';

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-card border p-base flex items-start justify-between gap-base shadow-sm ${
        toneStyles[tone] || toneStyles.info
      }`}
    >
      <div className="flex items-start gap-md min-w-0">
        <Icon name={iconName} className="text-title-lg shrink-0 mt-0.5" />
        <div className="min-w-0">
          {title && <p className="font-headline text-title-md text-light-on-surface">{title}</p>}
          {message && <p className="font-body text-body-md text-light-on-surface/90 mt-0.5">{message}</p>}
          {requestId && (
            <p className="font-mono text-mono-sm text-light-on-surface/80 mt-xs">
              Request ID: <code>{requestId}</code>
            </p>
          )}
        </div>
      </div>
      {onDismiss && (
        <Button size="sm" variant="secondary" onClick={onDismiss}>
          Dismiss
        </Button>
      )}
    </div>
  );
}
