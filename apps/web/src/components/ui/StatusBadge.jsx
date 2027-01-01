import { Icon } from './BrandMark.jsx';

const TONE_MAP = {
  success: {
    cls: 'bg-success-tint text-light-on-surface border-success',
    dot: 'bg-success',
    icon: 'check_circle',
  },
  warning: {
    cls: 'bg-warning-tint text-light-on-surface border-warning',
    dot: 'bg-warning',
    icon: 'schedule',
  },
  error: {
    cls: 'bg-danger-tint text-light-on-surface border-danger',
    dot: 'bg-danger',
    icon: 'error',
  },
  danger: {
    cls: 'bg-danger-tint text-light-on-surface border-danger',
    dot: 'bg-danger',
    icon: 'error',
  },
  info: {
    cls: 'bg-info-tint text-light-on-surface border-info',
    dot: 'bg-info',
    icon: 'info',
  },
  primary: {
    cls: 'bg-soft-mint text-on-soft-mint border-primary-emerald/25 dark:bg-primary-emerald/30 dark:text-accent-lime dark:border-accent-lime/30',
    dot: 'bg-primary-emerald dark:bg-accent-lime',
    icon: 'verified',
  },
  lime: {
    cls: 'bg-accent-lime text-on-accent-lime border-transparent',
    dot: 'bg-on-accent-lime',
    icon: 'bolt',
  },
  neutral: {
    cls: 'bg-light-surface-secondary text-light-on-surface border-light-border dark:bg-dark-surface-elevated dark:text-dark-on-surface dark:border-dark-border',
    dot: 'bg-light-text-secondary dark:bg-dark-text-secondary',
    icon: 'circle',
  },
};

export function StatusBadge({
  tone = 'neutral',
  children,
  dot = false,
  icon = null,
  className = '',
}) {
  const cfg = TONE_MAP[tone] || TONE_MAP.neutral;
  return (
    <span
      className={`inline-flex items-center gap-xs px-md py-xs rounded-full border font-label text-label-sm whitespace-nowrap ${cfg.cls} ${className}`}
    >
      {dot && <span className={`w-2 h-2 rounded-full shrink-0 ${cfg.dot}`} aria-hidden="true" />}
      {icon && <Icon name={icon === true ? cfg.icon : icon} className="text-label-md shrink-0" />}
      <span>{children}</span>
    </span>
  );
}
