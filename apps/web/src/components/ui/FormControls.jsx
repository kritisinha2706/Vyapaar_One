import { useRef } from 'react';
import { Icon } from './BrandMark.jsx';

const INPUT_BASE =
  'w-full min-h-[38px] px-md py-sm rounded-control bg-light-surface dark:bg-dark-surface-elevated border border-light-border dark:border-dark-border text-light-on-surface dark:text-dark-on-surface placeholder:text-light-text-secondary dark:placeholder:text-dark-text-secondary font-body text-body-md focus:border-light-primary dark:focus:border-accent-lime focus:ring-2 focus:ring-soft-mint dark:focus:ring-primary-emerald/40 outline-none transition-colors duration-state-change';

export function FormField({
  label,
  hint,
  error,
  required = false,
  icon,
  className = '',
  children,
  inputProps,
}) {
  return (
    <label className={`flex flex-col gap-xs ${className}`}>
      {label && (
        <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
          {label}
          {required && <span className="text-danger ml-0.5">*</span>}
        </span>
      )}
      {children || (
        <div className="relative flex items-center">
          {icon && (
            <Icon
              name={icon}
              className="absolute left-md text-light-text-secondary dark:text-dark-text-secondary text-title-md pointer-events-none"
            />
          )}
          <input
            {...inputProps}
            required={required}
            className={`${INPUT_BASE} ${icon ? 'pl-2xl' : ''} ${
              error ? 'border-danger focus:border-danger' : ''
            } ${inputProps?.className || ''}`}
          />
        </div>
      )}
      {error && <span className="font-label text-label-sm text-danger">{error}</span>}
      {!error && hint && (
        <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
          {hint}
        </span>
      )}
    </label>
  );
}

export function SelectInput({
  label,
  options = [],
  value,
  onChange,
  className = '',
  selectClassName = '',
  ...props
}) {
  return (
    <label className={`flex flex-col gap-xs ${className}`}>
      {label && (
        <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
          {label}
        </span>
      )}
      <select
        value={value}
        onChange={onChange}
        className={`${INPUT_BASE} pr-xl cursor-pointer ${selectClassName}`}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DatePicker({ label, value, onChange, className = '', ...props }) {
  return (
    <FormField
      label={label}
      className={className}
      inputProps={{
        type: 'date',
        value,
        onChange,
        className: 'tabular-nums',
        ...props,
      }}
    />
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search...',
  shortcut,
  className = '',
  ...props
}) {
  return (
    <div className={`relative flex items-center ${className}`}>
      <Icon
        name="search"
        className="absolute left-md text-light-text-secondary dark:text-dark-text-secondary text-title-md pointer-events-none"
      />
      <input
        type="search"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`${INPUT_BASE} pl-2xl ${shortcut ? 'pr-12' : ''}`}
        {...props}
      />
      {shortcut && (
        <kbd className="absolute right-sm px-xs py-0.5 rounded-sm bg-light-surface-secondary dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm text-light-text-secondary dark:text-dark-text-secondary pointer-events-none">
          {shortcut}
        </kbd>
      )}
    </div>
  );
}

export function FilterBar({ onSubmit, children, className = '' }) {
  const Tag = onSubmit ? 'form' : 'div';
  return (
    <Tag
      onSubmit={onSubmit}
      className={`bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border rounded-card p-base flex flex-wrap items-end gap-md shadow-sm ${className}`}
    >
      {children}
    </Tag>
  );
}

export function FileUploader({
  label = 'Upload file',
  accept = '.csv,.xlsx,.xml,.pdf,.jpg,.png',
  onFileSelect,
  selectedFileName,
  helperText = 'Drag and drop or click to browse',
}) {
  const inputRef = useRef(null);
  return (
    <div
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      role="button"
      tabIndex={0}
      className="border-2 border-dashed border-light-border dark:border-dark-border hover:border-primary-emerald dark:hover:border-accent-lime rounded-card p-xl bg-light-surface-secondary/50 dark:bg-dark-surface-elevated/50 flex flex-col items-center justify-center text-center gap-sm cursor-pointer transition-colors"
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && onFileSelect) onFileSelect(file);
        }}
      />
      <span className="w-10 h-10 rounded-control bg-soft-mint text-on-soft-mint dark:bg-primary-emerald/40 dark:text-accent-lime flex items-center justify-center">
        <Icon name="upload_file" className="text-title-lg" />
      </span>
      <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
        {selectedFileName || label}
      </p>
      <p className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
        {helperText}
      </p>
    </div>
  );
}
