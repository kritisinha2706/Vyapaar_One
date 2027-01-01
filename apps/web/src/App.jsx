import { useState, useEffect, useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSyncStatus } from './api.js';
import { buildHashRoute, parseHashRoute } from './utils.js';
import { OverviewView } from './views/OverviewView.jsx';
import { StockView } from './views/StockView.jsx';
import { PartiesView } from './views/PartiesView.jsx';
import { SyncView } from './views/SyncView.jsx';
import { InventoryView } from './views/InventoryView.jsx';
import { OrdersView } from './views/OrdersView.jsx';
import { AccountingView } from './views/AccountingView.jsx';
import { DispatchView } from './views/DispatchView.jsx';
import { PurchasesView } from './views/PurchasesView.jsx';
import { ReportsView } from './views/ReportsView.jsx';
import { SettingsView } from './views/SettingsView.jsx';
import { authClient } from './auth.js';
import { AuthPanel, AuthSplitShell } from './components/AuthPanel.jsx';
import { AppLayout, NAV_SECTIONS } from './components/ui/AppLayout.jsx';
import { Button } from './components/ui/Button.jsx';
import { Icon } from './components/ui/BrandMark.jsx';
import { Modal } from './components/ui/Overlays.jsx';
import { SearchInput } from './components/ui/FormControls.jsx';

const isNeonAuthMode = Boolean(authClient);

const INPRODUCTION_COMPANIES = ['VYAPAAR-01', 'MERIDIAN-02'];

const FIXTURE_ACTORS = [
  { id: 'fixture-owner', label: 'Owner (VYAPAAR-01)' },
  { id: 'fixture-accountant', label: 'Accountant (VYAPAAR-01)' },
  { id: 'fixture-other-owner', label: 'Owner (MERIDIAN-02)' },
  { id: 'fixture-disabled', label: 'Disabled user' },
  { id: 'fixture-unauth', label: 'Unauthenticated' },
];

export function App() {
  const queryClient = useQueryClient();
  const [company, setCompany] = useState('VYAPAAR-01');
  const [companyInput, setCompanyInput] = useState('VYAPAAR-01');
  const [actor, setActor] = useState(isNeonAuthMode ? '' : 'fixture-owner');
  const [neonAuth, setNeonAuth] = useState(null);
  const [signOutSignal, setSignOutSignal] = useState(0);
  const [locationState, setLocationState] = useState(() => parseHashRoute(window.location.hash));
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const effectiveToken = isNeonAuthMode ? neonAuth?.token || '' : neonAuth?.token || actor;
  const effectiveActorKey = isNeonAuthMode ? neonAuth?.user?.id || '' : neonAuth?.user?.id || actor;

  useEffect(() => {
    const onHashChange = () => {
      setLocationState(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigate = useCallback((route, params = {}) => {
    const nextHash = buildHashRoute(route, params);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      setLocationState(parseHashRoute(nextHash));
    }
  }, []);

  const updateParams = useCallback(
    (params) => {
      navigate(locationState.route, params);
    },
    [locationState.route, navigate]
  );

  // Scoped header metadata query; never flashes previous company or actor data.
  const statusQuery = useQuery({
    queryKey: [effectiveActorKey, company, 'sync-status'],
    queryFn: ({ signal }) => getSyncStatus({ token: effectiveToken, company, signal }),
    enabled: Boolean(effectiveToken && company),
  });

  const handleNeonAuthChange = useCallback(
    (authState) => {
      queryClient.clear();
      setNeonAuth(authState);
    },
    [queryClient]
  );

  const meta = statusQuery.data?.meta ?? null;

  function handleCompanyChange(nextCompany) {
    const trimmed = String(nextCompany ?? '').trim();
    if (!trimmed || trimmed === company) {
      setCompanyInput(company);
      return;
    }
    queryClient.clear();
    setCompany(trimmed);
    setCompanyInput(trimmed);
    navigate(locationState.route, {});
  }

  async function handleLogout() {
    if (isNeonAuthMode) {
      try {
        await authClient.signOut();
      } catch {
        // Always clear local auth state even if remote sign-out fails.
      }
      setNeonAuth(null);
      setSignOutSignal((n) => n + 1);
    }
    queryClient.clear();
    setActor('');
  }

  function handleActorChange(nextActor) {
    queryClient.clear();
    setActor(nextActor);
  }

  function getConnectionState() {
    if (!effectiveToken) return { tone: 'warning', label: 'Signed out' };
    if (statusQuery.isPending) return { tone: 'primary', label: 'Checking…' };
    if (statusQuery.isError) {
      const status = statusQuery.error?.status;
      if (status === 409) return { tone: 'warning', label: 'Waiting for import' };
      if (status === 403 || status === 401) return { tone: 'danger', label: 'Access blocked' };
      return { tone: 'danger', label: 'Offline / error' };
    }
    if (meta?.stale) return { tone: 'warning', label: 'Stale' };
    return { tone: 'success', label: 'Connected' };
  }

  const allNavItems = useMemo(() => NAV_SECTIONS.flatMap((s) => s.items), []);
  const filteredNavItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allNavItems;
    return allNavItems.filter(
      (i) => i.label.toLowerCase().includes(q) || i.id.toLowerCase().includes(q)
    );
  }, [allNavItems, searchQuery]);

  const roleLabel = isNeonAuthMode
    ? neonAuth?.user?.email || 'Authenticated'
    : FIXTURE_ACTORS.find((a) => a.id === actor)?.label || 'Signed out';

  // Signed-out full-screen Stitch authentication experience
  if (!effectiveToken) {
    if (isNeonAuthMode) {
      return (
        <AuthPanel
          onAuthChange={handleNeonAuthChange}
          signOutSignal={signOutSignal}
          company={company}
        />
      );
    }

    return (
      <AuthSplitShell company={company}>
        <div className="flex flex-col gap-xs">
          <h2 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
            Signed out
          </h2>
          <p className="font-body text-body-md text-light-text-secondary dark:text-dark-text-secondary">
            Cached data has been cleared. Select an actor token or sign in as Owner to review data.
          </p>
        </div>

        <div className="flex flex-col gap-md">
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            onClick={() => handleActorChange('fixture-owner')}
          >
            <span>Sign in as Owner (VYAPAAR-01)</span>
            <Icon name="arrow_forward" className="text-title-lg" />
          </Button>

          <label className="flex flex-col gap-xs">
            <span className="font-label text-label-sm text-light-text-secondary dark:text-dark-text-secondary">
              Or choose actor token
            </span>
            <select
              aria-label="Actor token"
              value={actor}
              onChange={(e) => handleActorChange(e.target.value)}
              className="w-full min-h-[38px] px-md py-sm rounded-control bg-light-surface dark:bg-dark-surface-elevated border border-light-border dark:border-dark-border text-light-on-surface dark:text-dark-on-surface font-body text-body-md"
            >
              <option value="">Signed out</option>
              {FIXTURE_ACTORS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} ({a.id})
                </option>
              ))}
            </select>
          </label>
        </div>
      </AuthSplitShell>
    );
  }

  const viewProps = {
    key: `${effectiveActorKey}-${company}`,
    actor: effectiveActorKey,
    token: effectiveToken,
    company,
  };

  return (
    <>
      <AuthPanel
        onAuthChange={handleNeonAuthChange}
        signOutSignal={signOutSignal}
        company={company}
      />

      <AppLayout
        activeRoute={locationState.route}
        onNavigate={navigate}
        company={company}
        companyInput={companyInput}
        onCompanyInputChange={(val) => {
          setCompanyInput(val);
          if (!isNeonAuthMode && INPRODUCTION_COMPANIES.includes(val)) {
            handleCompanyChange(val);
          }
        }}
        onSubmitCompany={handleCompanyChange}
        companies={INPRODUCTION_COMPANIES}
        isNeonAuthMode={isNeonAuthMode}
        actor={actor}
        fixtureActors={FIXTURE_ACTORS}
        onActorChange={handleActorChange}
        neonUser={neonAuth?.user}
        onLogout={handleLogout}
        meta={meta}
        connectionState={getConnectionState()}
        roleLabel={roleLabel}
        onOpenSearch={() => {
          setSearchQuery('');
          setSearchOpen(true);
        }}
      >
        {locationState.route === 'overview' ? (
          <OverviewView {...viewProps} onNavigate={navigate} />
        ) : locationState.route === 'stock' ? (
          <StockView
            {...viewProps}
            params={locationState.params}
            onUpdateParams={updateParams}
          />
        ) : locationState.route === 'parties' ? (
          <PartiesView
            {...viewProps}
            params={locationState.params}
            onUpdateParams={updateParams}
          />
        ) : locationState.route === 'inventory' ? (
          <InventoryView {...viewProps} />
        ) : locationState.route === 'orders' ? (
          <OrdersView {...viewProps} />
        ) : locationState.route === 'dispatch' ? (
          <DispatchView {...viewProps} />
        ) : locationState.route === 'purchases' ? (
          <PurchasesView {...viewProps} />
        ) : locationState.route === 'accounting' ? (
          <AccountingView {...viewProps} />
        ) : locationState.route === 'reports' ? (
          <ReportsView {...viewProps} />
        ) : locationState.route === 'settings' ? (
          <SettingsView
            company={company}
            isNeonAuthMode={isNeonAuthMode}
            neonUser={neonAuth?.user}
            actor={actor}
          />
        ) : (
          <SyncView {...viewProps} />
        )}
      </AppLayout>

      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Quick Navigation"
        subtitle="Jump to any VyaparOne workspace module"
      >
        <div className="flex flex-col gap-md">
          <SearchInput
            autoFocus
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Type a module name (e.g. Stock, Orders, Sync)…"
          />
          <ul className="divide-y divide-light-border dark:divide-dark-border rounded-card border border-light-border dark:border-dark-border overflow-hidden">
            {filteredNavItems.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    navigate(item.id);
                    setSearchOpen(false);
                  }}
                  className="w-full px-base py-md flex items-center justify-between hover:bg-light-surface-secondary dark:hover:bg-dark-surface-elevated text-left cursor-pointer"
                >
                  <span className="flex items-center gap-md font-label text-label-md">
                    <Icon name={item.icon} className="text-primary-emerald dark:text-accent-lime" />
                    <span>{item.label}</span>
                  </span>
                  <Icon name="arrow_forward" className="text-label-lg text-light-text-secondary" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Modal>
    </>
  );
}
