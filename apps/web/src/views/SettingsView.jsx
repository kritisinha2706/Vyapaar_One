import { useTheme } from '../theme.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { BentoGrid, ChartCard } from '../components/ui/BentoCard.jsx';
import { StatusBadge } from '../components/ui/StatusBadge.jsx';
import { Icon } from '../components/ui/BrandMark.jsx';

export function SettingsView({ company, isNeonAuthMode, neonUser, actor }) {
  const { theme, resolvedTheme, setTheme } = useTheme();

  const themeOptions = [
    { id: 'light', label: 'Light Mode', icon: 'light_mode', desc: 'Crisp off-white (#F5F6F8) with deep emerald accents' },
    { id: 'dark', label: 'Dark Mode', icon: 'dark_mode', desc: 'High-contrast deep forest (#0B1411) surfaces' },
    { id: 'system', label: 'System Default', icon: 'contrast', desc: `Follows OS preference (currently ${resolvedTheme})` },
  ];

  return (
    <div className="flex flex-col gap-xl">
      <PageHeader
        title="Settings & Appearance"
        subtitle="Manage your workspace theme, active company context, and session details."
      />

      <BentoGrid>
        <ChartCard
          colSpan="col-span-12 lg:col-span-7"
          title="Appearance & Theme"
          subtitle="Persisted automatically in your browser"
          icon="palette"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-md">
            {themeOptions.map((opt) => {
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  className={`p-lg rounded-card-sm border text-left flex flex-col gap-sm transition-colors cursor-pointer ${
                    active
                      ? 'bg-soft-mint/70 dark:bg-primary-emerald/40 border-primary-emerald dark:border-accent-lime'
                      : 'bg-light-surface-secondary/50 dark:bg-dark-surface-elevated border-light-border dark:border-dark-border hover:border-primary-emerald/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <Icon
                      name={opt.icon}
                      className={`text-title-lg ${
                        active ? 'text-primary-emerald dark:text-accent-lime' : 'text-light-text-secondary dark:text-dark-text-secondary'
                      }`}
                    />
                    {active && <StatusBadge tone="primary">Active</StatusBadge>}
                  </div>
                  <p className="font-headline text-title-md">{opt.label}</p>
                  <p className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </ChartCard>

        <ChartCard
          colSpan="col-span-12 lg:col-span-5"
          title="Session & Company Context"
          subtitle="Current authenticated workspace"
          icon="verified_user"
        >
          <dl className="divide-y divide-light-border dark:divide-dark-border rounded-card-sm border border-light-border dark:border-dark-border">
            <div className="p-md flex justify-between gap-sm">
              <dt className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
                Active Company
              </dt>
              <dd className="font-mono text-mono-sm font-semibold">{company}</dd>
            </div>
            <div className="p-md flex justify-between gap-sm">
              <dt className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
                Auth Provider
              </dt>
              <dd>
                <StatusBadge tone="primary">{isNeonAuthMode ? 'Neon Auth' : 'Fixture Token'}</StatusBadge>
              </dd>
            </div>
            <div className="p-md flex justify-between gap-sm">
              <dt className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
                Identity
              </dt>
              <dd className="font-mono text-mono-sm truncate">
                {neonUser?.email || neonUser?.name || actor || 'Signed out'}
              </dd>
            </div>
          </dl>
        </ChartCard>
      </BentoGrid>
    </div>
  );
}
