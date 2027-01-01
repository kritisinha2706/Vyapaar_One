import { Icon } from './BrandMark.jsx';

export function Breadcrumbs({ items = [] }) {
  if (!items.length) return null;
  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-sm font-label text-label-md min-w-0">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={idx} className="inline-flex items-center gap-sm min-w-0">
            {idx > 0 && (
              <span className="text-light-text-secondary dark:text-dark-text-secondary" aria-hidden="true">
                /
              </span>
            )}
            {item.onClick && !isLast ? (
              <button
                type="button"
                onClick={item.onClick}
                className="text-light-text-secondary dark:text-dark-text-secondary hover:text-light-on-surface dark:hover:text-dark-on-surface truncate cursor-pointer"
              >
                {item.label}
              </button>
            ) : (
              <span
                className={
                  isLast
                    ? 'text-light-on-surface dark:text-dark-on-surface font-semibold truncate'
                    : 'text-light-text-secondary dark:text-dark-text-secondary truncate'
                }
              >
                {item.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export function PageHeader({ title, subtitle, badge, actions, icon }) {
  return (
    <div className="flex flex-wrap items-start sm:items-center justify-between gap-base">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-sm">
          {icon && (
            <span className="w-9 h-9 rounded-control bg-soft-mint text-on-soft-mint dark:bg-dark-surface-elevated dark:text-accent-lime flex items-center justify-center shrink-0">
              <Icon name={icon} className="text-title-lg" />
            </span>
          )}
          <h1 className="font-headline text-headline-md sm:text-headline-lg text-light-on-background dark:text-dark-on-background">
            {title}
          </h1>
          {badge}
        </div>
        {subtitle && (
          <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary mt-xs">
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-sm sm:gap-md">{actions}</div>}
    </div>
  );
}
