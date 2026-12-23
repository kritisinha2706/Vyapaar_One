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

const COMPANIES = ['SS-DEMO', 'OTHER-CO'];

const FIXTURE_ACTORS = [
  { id: 'fixture-owner', label: 'Owner (SS-DEMO)' },
  { id: 'fixture-accountant', label: 'Accountant (SS-DEMO)' },
  { id: 'fixture-other-owner', label: 'Owner (OTHER-CO)' },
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
  const [company, setCompany] = useState('SS-DEMO');
  const [actor, setActor] = useState('fixture-owner');
  const [navCollapsed, setNavCollapsed] = useState(true);
  const [locationState, setLocationState] = useState(() => parseHashRoute(window.location.hash));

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
    queryKey: [actor, company, 'sync-status'],
    queryFn: ({ signal }) => getSyncStatus({ token: actor, company, signal }),
    enabled: Boolean(actor && company),
  });

  const meta = statusQuery.data?.meta ?? null;

  function handleCompanyChange(nextCompany) {
    queryClient.clear();
    setCompany(nextCompany);
    navigate(locationState.route, {});
  }

  function handleLogout() {
    queryClient.clear();
    setActor('');
  }

  function handleActorChange(nextActor) {
    queryClient.clear();
    setActor(nextActor);
  }

  function connectionPill() {
    if (!actor) return <span className="badge badge-warning">Signed out</span>;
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
            <div className="brand-title">SS Associate</div>
            <div className="brand-sub">Office review · W01</div>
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
          Read-only visibility pilot. Tally transport disabled.
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-controls">
            <span className="badge badge-primary">Demo mode</span>
            {meta?.fixture && <span className="badge badge-warning">Demo data</span>}

            <label className="field-inline">
              <span>Company</span>
              <select
                className="select"
                aria-label="Company"
                value={company}
                onChange={(e) => handleCompanyChange(e.target.value)}
              >
                {COMPANIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="field-inline">
              <span>Actor</span>
              <select
                className="select"
                aria-label="Demo actor token"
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

            {actor && (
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
          {!actor ? (
            <StatePanel
              title="Signed out"
              message="Cached data has been cleared. Select a fixture actor token above to review data in Demo mode."
              action={
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleActorChange('fixture-owner')}
                >
                  Sign in as Owner (SS-DEMO)
                </button>
              }
            />
          ) : locationState.route === 'overview' ? (
            <OverviewView
              key={`${actor}-${company}`}
              actor={actor}
              token={actor}
              company={company}
              onNavigate={navigate}
            />
          ) : locationState.route === 'stock' ? (
            <StockView
              key={`${actor}-${company}`}
              actor={actor}
              token={actor}
              company={company}
              params={locationState.params}
              onUpdateParams={updateParams}
            />
          ) : locationState.route === 'parties' ? (
            <PartiesView
              key={`${actor}-${company}`}
              actor={actor}
              token={actor}
              company={company}
              params={locationState.params}
              onUpdateParams={updateParams}
            />
          ) : locationState.route === 'inventory' ? (
            <InventoryView key={`${actor}-${company}`} actor={actor} token={actor} company={company} />
          ) : locationState.route === 'orders' ? (
            <OrdersView key={`${actor}-${company}`} actor={actor} token={actor} company={company} />
          ) : locationState.route === 'accounting' ? (
            <AccountingView key={`${actor}-${company}`} actor={actor} token={actor} company={company} />
          ) : (
            <SyncView key={`${actor}-${company}`} actor={actor} token={actor} company={company} />
          )}
        </main>
      </div>
    </div>
  );
}
