import { useState, useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSyncStatus } from './api.js';
import { buildHashRoute, formatIST, parseHashRoute } from './utils.js';
import { OverviewView } from './views/OverviewView.jsx';
import { StockView } from './views/StockView.jsx';
import { PartiesView } from './views/PartiesView.jsx';
import { SyncView } from './views/SyncView.jsx';
import { InventoryView } from './views/InventoryView.jsx';
import { OrdersView } from './views/OrdersView.jsx';
import { AccountingView } from './views/AccountingView.jsx';
import { StatePanel } from './components/StatePanel.jsx';
import { authClient } from './auth.js';
import { AuthPanel } from './components/AuthPanel.jsx';

const isNeonAuthMode = Boolean(authClient);

const INPRODUCTION_COMPANIES = ['VYAPAAR-01', 'MERIDIAN-02'];

const FIXTURE_ACTORS = [
  { id: 'fixture-owner', label: 'Owner (VYAPAAR-01)' },
  { id: 'fixture-accountant', label: 'Accountant (VYAPAAR-01)' },
  { id: 'fixture-other-owner', label: 'Owner (MERIDIAN-02)' },
  { id: 'fixture-disabled', label: 'Disabled user' },
  { id: 'fixture-unauth', label: 'Unauthenticated' },
];

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview' },
  { id: 'stock', label: 'Stock' },
  { id: 'parties', label: 'Parties' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'orders', label: 'Orders' },
  { id: 'accounting', label: 'Accounting' },
  { id: 'sync', label: 'Sync' },
];

export function App() {
  const queryClient = useQueryClient();
  const [company, setCompany] = useState('VYAPAAR-01');
  const [companyInput, setCompanyInput] = useState('VYAPAAR-01');
  const [actor, setActor] = useState(isNeonAuthMode ? '' : 'fixture-owner');
  const [neonAuth, setNeonAuth] = useState(null);
  const [signOutSignal, setSignOutSignal] = useState(0);
  const [navCollapsed, setNavCollapsed] = useState(true);
  const [locationState, setLocationState] = useState(() => parseHashRoute(window.location.hash));

  const effectiveToken = isNeonAuthMode ? neonAuth?.token || '' : neonAuth?.token || actor;
  const effectiveActorKey = isNeonAuthMode ? neonAuth?.user?.id || '' : neonAuth?.user?.id || actor;

  useEffect(() => {
    const onHashChange = () => {
      setLocationState(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((route, params = {}) => {
    const nextHash = buildHashRoute(route, params);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      setLocationState(parseHashRoute(nextHash));
    }
    setNavCollapsed(true);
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

  function connectionPill() {
    if (!effectiveToken) return <span className="badge badge-warning">Signed out</span>;
    if (statusQuery.isPending) return <span className="badge badge-primary">Checking…</span>;
    if (statusQuery.isError) {
      const status = statusQuery.error?.status;
      if (status === 409) return <span className="badge badge-warning">Waiting for import</span>;
      if (status === 403 || status === 401) {
        return <span className="badge badge-error">Access blocked</span>;
      }
      return <span className="badge badge-error">Offline / error</span>;
    }
    if (meta?.stale) return <span className="badge badge-warning">Stale</span>;
    return <span className="badge badge-success">Connected</span>;
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar${navCollapsed ? ' collapsed' : ''}`} aria-label="Main navigation">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div className="brand" style={{ borderBottom: 'none', marginBottom: 0, paddingBottom: 6 }}>
            <div className="brand-title">VyapaarOne</div>
            <div className="brand-sub">All-in-One Business OS</div>
          </div>
          <button
            type="button"
            className="btn menu-toggle"
            aria-expanded={!navCollapsed}
            onClick={() => setNavCollapsed((v) => !v)}
          >
            Menu
          </button>
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const active = locationState.route === item.id;
            return (
              <a
                key={item.id}
                href={buildHashRoute(item.id)}
                className={`nav-link${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => setNavCollapsed(true)}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          Inventory, orders, billing, and team operations in one workspace.
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-controls">
            <span className="badge badge-primary">{isNeonAuthMode ? 'Neon Auth' : 'In production'}</span>

            <form
              className="field-inline"
              onSubmit={(e) => {
                e.preventDefault();
                handleCompanyChange(companyInput);
              }}
            >
              <label htmlFor="company-input">Company</label>
              <input
                id="company-input"
                className="input"
                aria-label="Company"
                list={isNeonAuthMode ? undefined : 'companies'}
                value={companyInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setCompanyInput(val);
                  if (!isNeonAuthMode && INPRODUCTION_COMPANIES.includes(val)) {
                    handleCompanyChange(val);
                  }
                }}
                onBlur={() => handleCompanyChange(companyInput)}
                placeholder="Company code"
                style={{ width: 132 }}
              />
              {!isNeonAuthMode && (
                <datalist id="companies">
                  {INPRODUCTION_COMPANIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              )}
            </form>

            {!isNeonAuthMode && (
              <label className="field-inline">
                <span>Actor</span>
                <select
                  className="select"
                  aria-label="Actor token"
                  value={actor}
                  onChange={(e) => handleActorChange(e.target.value)}
                >
                  <option value="">Signed out</option>
                  {FIXTURE_ACTORS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label} ({a.id})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {(isNeonAuthMode ? Boolean(neonAuth?.user) : Boolean(actor)) && (
              <button type="button" className="btn" onClick={handleLogout}>
                Logout
              </button>
            )}
          </div>

          <div className="topbar-meta">
            <span>
              Business date: <strong className="tabular">{meta?.date ?? '—'}</strong>
            </span>
            <span>
              Cutoff: <strong className="tabular">{meta ? formatIST(meta.cutoff) : '—'}</strong>
            </span>
            {connectionPill()}
          </div>
        </header>

        <main className="content">
          <AuthPanel onAuthChange={handleNeonAuthChange} signOutSignal={signOutSignal} />
          {!effectiveToken ? (
            <StatePanel
              title="Signed out"
              message={
                isNeonAuthMode
                  ? 'Sign in above to access VyapaarOne.'
                  : 'Cached data has been cleared. Sign in above or select an actor token to review data.'
              }
              action={
                isNeonAuthMode ? null : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleActorChange('fixture-owner')}
                  >
                    Sign in as Owner (VYAPAAR-01)
                  </button>
                )
              }
            />
          ) : locationState.route === 'overview' ? (
            <OverviewView
              key={`${effectiveActorKey}-${company}`}
              actor={effectiveActorKey}
              token={effectiveToken}
              company={company}
              onNavigate={navigate}
            />
          ) : locationState.route === 'stock' ? (
            <StockView
              key={`${effectiveActorKey}-${company}`}
              actor={effectiveActorKey}
              token={effectiveToken}
              company={company}
              params={locationState.params}
              onUpdateParams={updateParams}
            />
          ) : locationState.route === 'parties' ? (
            <PartiesView
              key={`${effectiveActorKey}-${company}`}
              actor={effectiveActorKey}
              token={effectiveToken}
              company={company}
              params={locationState.params}
              onUpdateParams={updateParams}
            />
          ) : locationState.route === 'inventory' ? (
            <InventoryView key={`${effectiveActorKey}-${company}`} actor={effectiveActorKey} token={effectiveToken} company={company} />
          ) : locationState.route === 'orders' ? (
            <OrdersView key={`${effectiveActorKey}-${company}`} actor={effectiveActorKey} token={effectiveToken} company={company} />
          ) : locationState.route === 'accounting' ? (
            <AccountingView key={`${effectiveActorKey}-${company}`} actor={effectiveActorKey} token={effectiveToken} company={company} />
          ) : (
            <SyncView key={`${effectiveActorKey}-${company}`} actor={effectiveActorKey} token={effectiveToken} company={company} />
          )}
        </main>
      </div>
    </div>
  );
}
