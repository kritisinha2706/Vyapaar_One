import { useState } from 'react';
import { buildHashRoute, formatIST } from '../../utils.js';
import { BrandMark, Icon } from './BrandMark.jsx';
import { Breadcrumbs } from './PageHeader.jsx';
import { CompanySwitcher } from './CompanySwitcher.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';
import { StatusBadge } from './StatusBadge.jsx';
import { Button } from './Button.jsx';

export const NAV_SECTIONS = [
  {
    title: 'Workspace',
    items: [
      { id: 'overview', label: 'Overview', icon: 'grid_view' },
      { id: 'stock', label: 'Stock', icon: 'inventory_2' },
      { id: 'parties', label: 'Parties', icon: 'groups' },
    ],
  },
  {
    title: 'Operations',
    items: [
      { id: 'inventory', label: 'Inventory', icon: 'warehouse' },
      { id: 'orders', label: 'Orders', icon: 'shopping_bag' },
      { id: 'dispatch', label: 'Dispatch', icon: 'local_shipping' },
      { id: 'purchases', label: 'Purchases', icon: 'receipt_long' },
    ],
  },
  {
    title: 'Finance',
    items: [
      { id: 'accounting', label: 'Accounting', icon: 'account_balance' },
      { id: 'reports', label: 'Reports', icon: 'bar_chart' },
    ],
  },
  {
    title: 'System',
    items: [
      { id: 'sync', label: 'Sync', icon: 'sync', showSyncDot: true },
      { id: 'settings', label: 'Settings', icon: 'settings' },
    ],
  },
];

const MOBILE_BOTTOM_NAV = [
  { id: 'overview', label: 'Overview', icon: 'grid_view' },
  { id: 'stock', label: 'Stock', icon: 'inventory_2' },
  { id: 'orders', label: 'Orders', icon: 'shopping_bag' },
  { id: 'accounting', label: 'Finance', icon: 'account_balance' },
];

export function AppLayout({
  activeRoute,
  onNavigate,
  company,
  companyInput,
  onCompanyInputChange,
  onSubmitCompany,
  companies,
  isNeonAuthMode,
  actor,
  fixtureActors,
  onActorChange,
  neonUser,
  onLogout,
  meta,
  connectionState,
  roleLabel,
  onOpenSearch,
  children,
}) {
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeNavItem = NAV_SECTIONS.flatMap((s) => s.items).find((i) => i.id === activeRoute);
  const userName = neonUser?.name || neonUser?.email || roleLabel || 'VyaparOne User';
  const userInitials = userName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'VO';

  function renderConnectionBadge() {
    if (!connectionState) return null;
    const { tone, label } = connectionState;
    return (
      <StatusBadge tone={tone} dot>
        {label}
      </StatusBadge>
    );
  }

  function renderSidebarNav(isMobile = false) {
    return (
      <nav aria-label="Main navigation" className="flex flex-col gap-base">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            {(!sidebarCompact || isMobile) && (
              <p className="px-sm mb-xs font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary uppercase tracking-wider">
                {section.title}
              </p>
            )}
            <ul className="flex flex-col gap-xs">
              {section.items.map((item) => {
                const active = activeRoute === item.id;
                return (
                  <li key={item.id}>
                    <a
                      href={buildHashRoute(item.id)}
                      aria-current={active ? 'page' : undefined}
                      title={sidebarCompact && !isMobile ? item.label : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex items-center justify-between px-md py-sm rounded-control font-label text-label-md transition-colors duration-state-change ${
                        active
                          ? 'bg-soft-mint text-on-soft-mint dark:bg-primary-emerald dark:text-white border border-primary-emerald/15 dark:border-accent-lime/35 shadow-sm'
                          : 'text-light-text-secondary dark:text-dark-text-secondary hover:bg-light-surface-secondary dark:hover:bg-dark-surface-elevated hover:text-light-on-surface dark:hover:text-white border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-md min-w-0">
                        <Icon
                          name={item.icon}
                          className={`text-title-lg shrink-0 ${
                            active
                              ? 'text-primary-emerald dark:text-accent-lime'
                              : 'text-light-text-secondary dark:text-dark-text-secondary'
                          }`}
                        />
                        {(!sidebarCompact || isMobile) && (
                          <span className="truncate">{item.label}</span>
                        )}
                      </span>
                      {item.showSyncDot && (!sidebarCompact || isMobile) && (
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            connectionState?.tone === 'success'
                              ? 'bg-success'
                              : connectionState?.tone === 'warning'
                                ? 'bg-warning'
                                : 'bg-danger'
                          }`}
                          aria-label={connectionState?.label || 'Sync status'}
                        />
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    );
  }

  return (
    <div className="min-h-screen flex bg-light-background dark:bg-dark-background text-light-on-background dark:text-dark-on-background">
      {/* Desktop Persistent Sidebar */}
      <aside
        className={`hidden lg:flex shrink-0 flex-col justify-between bg-light-surface dark:bg-dark-sidebar border-r border-light-border dark:border-dark-border min-h-screen p-base transition-all duration-state-change ${
          sidebarCompact ? 'w-[76px]' : 'w-64'
        }`}
      >
        <div className="flex flex-col gap-lg">
          <div className="flex items-center justify-between gap-sm px-xs py-xs">
            <div className="flex items-center gap-md min-w-0">
              <BrandMark size={34} />
              {!sidebarCompact && (
                <div className="min-w-0">
                  <span className="font-headline text-title-lg text-light-on-surface dark:text-white block truncate">
                    VyaparOne
                  </span>
                  <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary block truncate">
                    {company || 'Enterprise OS'}
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSidebarCompact((v) => !v)}
              aria-label={sidebarCompact ? 'Expand sidebar' : 'Collapse sidebar'}
              className="w-7 h-7 rounded-sm flex items-center justify-center text-light-text-secondary dark:text-dark-text-secondary hover:bg-light-surface-secondary dark:hover:bg-dark-surface-elevated cursor-pointer"
            >
              <Icon name={sidebarCompact ? 'chevron_right' : 'chevron_left'} className="text-title-md" />
            </button>
          </div>

          {renderSidebarNav(false)}
        </div>

        <div className="pt-base border-t border-light-border dark:border-dark-border flex flex-col gap-xs">
          {!sidebarCompact ? (
            <ThemeToggle variant="sidebar" />
          ) : (
            <div className="flex justify-center">
              <ThemeToggle variant="icon" />
            </div>
          )}

          <div className="flex items-center gap-md px-sm py-sm">
            <div className="w-8 h-8 rounded-full bg-soft-mint text-on-soft-mint dark:bg-primary-emerald dark:text-accent-lime flex items-center justify-center font-label text-label-sm font-semibold shrink-0">
              {userInitials}
            </div>
            {!sidebarCompact && (
              <div className="min-w-0 flex-1">
                <p className="font-label text-label-md text-light-on-surface dark:text-white truncate">
                  {userName}
                </p>
                <p className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary truncate">
                  {roleLabel || (isNeonAuthMode ? 'Neon Auth' : 'Workspace')}
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-light-surface dark:bg-dark-sidebar h-full p-base flex flex-col justify-between border-r border-light-border dark:border-dark-border overflow-y-auto z-10">
            <div className="flex flex-col gap-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-md">
                  <BrandMark size={32} />
                  <div>
                    <span className="font-headline text-title-lg block">VyaparOne</span>
                    <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary block">
                      {company}
                    </span>
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Close navigation"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <Icon name="close" />
                </Button>
              </div>
              {renderSidebarNav(true)}
            </div>
            <div className="pt-base border-t border-light-border dark:border-dark-border flex flex-col gap-sm">
              <ThemeToggle variant="sidebar" />
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 lg:pb-0">
        {/* Sticky Top Utility Bar */}
        <header className="sticky top-0 z-20 min-h-16 py-sm bg-light-surface dark:bg-dark-surface border-b border-light-border dark:border-dark-border px-base lg:px-xl flex flex-wrap items-center justify-between gap-sm">
          <div className="flex items-center gap-sm sm:gap-base min-w-0">
            <button
              type="button"
              aria-label="Toggle navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-sm rounded-control border border-light-border dark:border-dark-border text-light-on-surface dark:text-dark-on-surface cursor-pointer"
            >
              <Icon name="menu" className="text-title-lg" />
            </button>
            <Breadcrumbs
              items={[
                { label: company || 'VyaparOne' },
                { label: activeNavItem?.label || 'Overview' },
              ]}
            />
          </div>

          <div className="flex flex-wrap items-center gap-xs sm:gap-sm">
            {onOpenSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                className="hidden md:flex items-center gap-sm px-md py-1.5 rounded-control bg-light-surface-secondary dark:bg-dark-surface-elevated border border-light-border dark:border-dark-border w-56 text-left hover:border-light-primary/50 transition-colors cursor-pointer"
              >
                <Icon name="search" className="text-title-md text-light-text-secondary dark:text-dark-text-secondary" />
                <span className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary flex-1 truncate">
                  Search…
                </span>
                <kbd className="px-xs py-0.5 rounded-sm bg-light-surface dark:bg-dark-surface border border-light-border dark:border-dark-border font-mono text-mono-sm text-light-text-secondary dark:text-dark-text-secondary">
                  ⌘K
                </kbd>
              </button>
            )}

            <CompanySwitcher
              companyInput={companyInput}
              onCompanyInputChange={onCompanyInputChange}
              onSubmitCompany={onSubmitCompany}
              companies={companies}
              isNeonAuthMode={isNeonAuthMode}
            />

            {!isNeonAuthMode && (
              <select
                aria-label="Actor token"
                value={actor}
                onChange={(e) => onActorChange(e.target.value)}
                className="min-h-[34px] px-sm py-1 rounded-control bg-light-surface-secondary dark:bg-dark-surface-elevated border border-light-border dark:border-dark-border text-light-on-surface dark:text-dark-on-surface font-label text-label-sm cursor-pointer"
              >
                <option value="">Signed out</option>
                {fixtureActors.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.id})
                  </option>
                ))}
              </select>
            )}

            <div className="hidden xl:flex items-center gap-sm font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary px-xs">
              <span>
                Date: <strong className="text-light-on-surface dark:text-dark-on-surface tabular-nums">{meta?.date ?? '—'}</strong>
              </span>
              <span>
                Cutoff: <strong className="text-light-on-surface dark:text-dark-on-surface tabular-nums">{meta ? formatIST(meta.cutoff) : '—'}</strong>
              </span>
            </div>

            {renderConnectionBadge()}

            <div className="lg:hidden">
              <ThemeToggle variant="icon" />
            </div>

            {(isNeonAuthMode ? Boolean(neonUser) : Boolean(actor)) && (
              <Button size="sm" variant="secondary" onClick={onLogout}>
                <Icon name="logout" className="text-label-lg" />
                <span className="hidden sm:inline">Logout</span>
              </Button>
            )}
          </div>
        </header>

        <main className="p-base sm:p-xl flex flex-col gap-xl max-w-[1440px] w-full mx-auto flex-1">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (M01-M08) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-light-surface dark:bg-dark-sidebar border-t border-light-border dark:border-dark-border grid grid-cols-5 items-center px-xs"
      >
        {MOBILE_BOTTOM_NAV.map((item) => {
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-control cursor-pointer ${
                active
                  ? 'text-primary-emerald dark:text-accent-lime font-semibold'
                  : 'text-light-text-secondary dark:text-dark-text-secondary'
              }`}
            >
              <Icon name={item.icon} className="text-title-lg" filled={active} />
              <span className="font-label text-[11px]">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 py-1 text-light-text-secondary dark:text-dark-text-secondary cursor-pointer"
        >
          <Icon name="apps" className="text-title-lg" />
          <span className="font-label text-[11px]">More</span>
        </button>
      </nav>
    </div>
  );
}
