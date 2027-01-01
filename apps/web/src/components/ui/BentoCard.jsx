import { Icon } from './BrandMark.jsx';

export function BentoGrid({ children, className = '' }) {
  return (
    <div className={`grid grid-cols-12 gap-base lg:gap-lg items-stretch ${className}`}>
      {children}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  subtext,
  badge,
  icon,
  variant = 'surface', // 'hero' | 'surface'
  colSpan = 'col-span-12 sm:col-span-6 lg:col-span-3',
  footer,
  children,
  className = '',
}) {
  const isHero = variant === 'hero';
  return (
    <article
      className={`${colSpan} rounded-card p-lg lg:p-xl flex flex-col justify-between gap-md shadow-sm ${
        isHero
          ? 'bg-primary-emerald text-light-on-primary border border-dark-emerald'
          : 'bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface border border-light-border dark:border-dark-border'
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-sm">
        <span
          className={`font-label text-label-md ${
            isHero ? 'text-soft-mint' : 'text-light-text-secondary dark:text-dark-text-secondary'
          }`}
        >
          {label}
        </span>
        {badge ||
          (icon && (
            <span
              className={`w-8 h-8 rounded-control flex items-center justify-center shrink-0 ${
                isHero
                  ? 'bg-dark-emerald text-accent-lime'
                  : 'bg-soft-mint text-on-soft-mint dark:bg-dark-surface-elevated dark:text-accent-lime'
              }`}
            >
              <Icon name={icon} className="text-title-md" />
            </span>
          ))}
      </div>

      <div>
        <p
          className={`font-display text-display-md-mobile lg:text-display-md tabular-nums whitespace-nowrap ${
            isHero ? 'text-light-on-primary' : 'text-light-on-surface dark:text-dark-on-surface'
          }`}
        >
          {value}
        </p>
        {subtext && (
          <p
            className={`font-label text-label-sm mt-xs ${
              isHero ? 'text-soft-mint/90' : 'text-light-text-secondary dark:text-dark-text-secondary'
            }`}
          >
            {subtext}
          </p>
        )}
      </div>

      {children}

      {footer && (
        <div
          className={`pt-sm border-t ${
            isHero ? 'border-white/15' : 'border-light-border dark:border-dark-border'
          }`}
        >
          {footer}
        </div>
      )}
    </article>
  );
}

export function ChartCard({
  title,
  subtitle,
  icon,
  action,
  colSpan = 'col-span-12 lg:col-span-6',
  children,
  className = '',
}) {
  return (
    <article
      className={`${colSpan} bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-lg lg:p-xl shadow-sm flex flex-col justify-between gap-base ${className}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-sm">
        <div className="flex items-start gap-sm">
          {icon && (
            <Icon name={icon} className="text-light-primary dark:text-accent-lime text-title-lg mt-0.5 shrink-0" />
          )}
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              {title}
            </h2>
            {subtitle && (
              <p className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        {action}
      </header>
      {children}
    </article>
  );
}
