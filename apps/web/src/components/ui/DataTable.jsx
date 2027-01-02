import { Button } from './Button.jsx';
import { Icon } from './BrandMark.jsx';

export function DataTable({
  columns = [],
  rows = [],
  rowKey,
  onRowClick,
  selectedKey,
  emptyState,
  className = '',
}) {
  if (!rows.length && emptyState) {
    return emptyState;
  }

  return (
    <div
      className={`bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card overflow-hidden shadow-sm ${className}`}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-light-border dark:border-dark-border bg-light-surface-secondary dark:bg-dark-surface-elevated">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`py-md px-base font-label text-label-sm uppercase tracking-wider text-light-text-secondary dark:text-dark-text-secondary whitespace-nowrap ${
                    col.align === 'right' ? 'text-right' : 'text-left'
                  } ${col.headerClassName || ''}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-light-border dark:divide-dark-border font-body text-table-md">
            {rows.map((row, idx) => {
              const key = rowKey ? rowKey(row, idx) : idx;
              const isSelected = selectedKey != null && selectedKey === key;
              const clickable = Boolean(onRowClick);
              return (
                <tr
                  key={key}
                  tabIndex={clickable ? 0 : undefined}
                  role={clickable ? 'button' : undefined}
                  aria-pressed={clickable ? isSelected : undefined}
                  onClick={clickable ? () => onRowClick(row) : undefined}
                  onKeyDown={
                    clickable
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                  className={`transition-colors duration-state-change ${
                    clickable ? 'cursor-pointer hover:bg-light-surface-secondary/70 dark:hover:bg-dark-surface-elevated/80' : ''
                  } ${isSelected ? 'bg-soft-mint/60 dark:bg-primary-emerald/30' : ''}`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`py-md px-base ${
                        col.align === 'right' ? 'text-right tabular-nums' : 'text-left'
                      } ${col.cellClassName || ''}`}
                    >
                      {col.render ? col.render(row, idx) : row[col.key] ?? '—'}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Pagination({ page = 1, totalPages = 1, totalItems, onPageChange }) {
  if (totalPages <= 1 && totalItems == null) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-sm px-base py-md bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card">
      <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary tabular-nums">
        Page {page} of {Math.max(1, totalPages)}
        {totalItems != null ? ` · ${totalItems} total` : ''}
      </span>
      <div className="flex items-center gap-xs">
        <Button
          size="sm"
          variant="secondary"
          disabled={page <= 1}
          onClick={() => onPageChange?.(page - 1)}
        >
          <Icon name="chevron_left" className="text-label-lg" />
          <span>Previous</span>
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={page >= totalPages}
          onClick={() => onPageChange?.(page + 1)}
        >
          <span>Next</span>
          <Icon name="chevron_right" className="text-label-lg" />
        </Button>
      </div>
    </div>
  );
}
