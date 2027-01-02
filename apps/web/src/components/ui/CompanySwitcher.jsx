import { Icon } from './BrandMark.jsx';

export function CompanySwitcher({
  companyInput,
  onCompanyInputChange,
  onSubmitCompany,
  companies = [],
  isNeonAuthMode = false,
}) {
  return (
    <form
      className="flex items-center gap-xs"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmitCompany(companyInput);
      }}
    >
      <div className="relative flex items-center">
        <Icon
          name="domain"
          className="absolute left-sm text-light-primary dark:text-accent-lime text-title-md pointer-events-none"
        />
        <input
          id="company-input"
          aria-label="Company"
          list={isNeonAuthMode ? undefined : 'vyapar-companies'}
          value={companyInput}
          onChange={(e) => onCompanyInputChange(e.target.value)}
          onBlur={() => onSubmitCompany(companyInput)}
          placeholder="Company code"
          className="w-36 min-h-[34px] pl-8 pr-sm py-1 rounded-control bg-light-surface-secondary dark:bg-dark-surface-elevated border border-light-border dark:border-dark-border text-light-on-surface dark:text-dark-on-surface font-mono text-mono-sm focus:border-light-primary dark:focus:border-accent-lime outline-none"
        />
        {!isNeonAuthMode && companies.length > 0 && (
          <datalist id="vyapar-companies">
            {companies.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        )}
      </div>
    </form>
  );
}
