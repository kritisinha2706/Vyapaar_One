const VARIANT_CLASSES = {
  primary:
    'bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary hover:bg-dark-emerald dark:hover:bg-primary-emerald dark:hover:text-white border border-transparent shadow-sm',
  secondary:
    'bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface border border-light-border dark:border-dark-border hover:bg-light-surface-secondary dark:hover:bg-dark-surface-elevated shadow-sm',
  ghost:
    'bg-transparent text-light-text-secondary dark:text-dark-text-secondary hover:bg-light-surface-secondary dark:hover:bg-dark-surface-elevated hover:text-light-on-surface dark:hover:text-dark-on-surface border border-transparent',
  lime:
    'bg-accent-lime text-on-accent-lime hover:brightness-95 border border-transparent shadow-sm',
  danger:
    'bg-danger text-white hover:brightness-90 border border-transparent shadow-sm',
  subtle:
    'bg-soft-mint text-on-soft-mint dark:bg-dark-surface-elevated dark:text-accent-lime hover:brightness-95 border border-primary-emerald/15 dark:border-dark-border',
};

const SIZE_CLASSES = {
  sm: 'px-md py-xs text-label-sm min-h-[32px]',
  md: 'px-base py-sm text-label-md min-h-[38px]',
  lg: 'px-lg py-md text-label-lg min-h-[44px]',
  icon: 'w-9 h-9 p-0 justify-center',
};

export function Button({
  children,
  variant = 'secondary',
  size = 'md',
  type = 'button',
  className = '',
  disabled = false,
  ...props
}) {
  const vCls = VARIANT_CLASSES[variant] || VARIANT_CLASSES.secondary;
  const sCls = SIZE_CLASSES[size] || SIZE_CLASSES.md;
  return (
    <button
      type={type}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-sm rounded-control font-label whitespace-nowrap transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-lime disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${vCls} ${sCls} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
