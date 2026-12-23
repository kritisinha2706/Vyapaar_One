import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getStock } from '../api.js';
import { sortStock, formatIST } from '../utils.js';
import { StatePanel, renderApiFailure } from '../components/StatePanel.jsx';

export function StockView({ actor, token, company, params, onUpdateParams }) {
  const yardFilter = params.yard ?? '';
  const skuFilter = params.sku ?? '';

  const [yardInput, setYardInput] = useState(yardFilter);
  const [skuInput, setSkuInput] = useState(skuFilter);

  useEffect(() => {
    setYardInput(yardFilter);
    setSkuInput(skuFilter);
  }, [yardFilter, skuFilter]);

  const query = useQuery({
    queryKey: [actor, company, 'stock', yardFilter, skuFilter],
    queryFn: ({ signal }) =>
      getStock({ token, company, yard: yardFilter, sku: skuFilter, signal }),
    enabled: Boolean(actor && token && company),
  });

  function applyFilters(e) {
    e.preventDefault();
    onUpdateParams({ yard: yardInput.trim(), sku: skuInput.trim() });
  }

  function clearFilters() {
    setYardInput('');
    setSkuInput('');
    onUpdateParams({});
  }

  const items = query.data ? sortStock(query.data.items) : [];

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Stock</h1>
          <p className="page-subtitle">
            {query.data?.meta ? (
              <>
                Source: <strong>Tally stock</strong> · Cutoff{' '}
                <span className="tabular">{formatIST(query.data.meta.cutoff)}</span>
              </>
            ) : (
              'Source: Tally stock'
            )}
          </p>
        </div>
        {query.isFetching && !query.isPending && (
          <span className="badge badge-primary">Refreshing…</span>
        )}
      </div>

      <form className="card filter-bar" onSubmit={applyFilters}>
        <label className="filter-group">
          <span>Yard</span>
          <input
            className="input"
            type="text"
            placeholder="e.g. A"
            value={yardInput}
            onChange={(e) => setYardInput(e.target.value)}
          />
        </label>
        <label className="filter-group">
          <span>SKU</span>
          <input
            className="input"
            type="text"
            placeholder="e.g. T12"
            value={skuInput}
            onChange={(e) => setSkuInput(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary">
          Apply filters
        </button>
        {(yardFilter || skuFilter) && (
          <button type="button" className="btn" onClick={clearFilters}>
            Clear
          </button>
        )}
      </form>

      {query.isPending ? (
        <StatePanel title="Loading stock..." message={`Fetching stock positions for ${company}.`} />
      ) : query.isError ? (
        renderApiFailure(query.error, {
          fallbackTitle: 'Could not load stock',
          onRetry: () => query.refetch(),
        })
      ) : items.length === 0 ? (
        <StatePanel
          title="No matching stock"
          message="No positions matched the current yard and SKU filters."
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Yard</th>
                <th>SKU</th>
                <th>Material</th>
                <th className="num-col">Quantity</th>
                <th>Unit</th>
                <th>Source</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={`${row.yard}-${row.sku}`}>
                  <td><strong>{row.yard}</strong></td>
                  <td><code>{row.sku}</code></td>
                  <td>{row.label}</td>
                  <td className="num-col tabular"><strong>{row.quantity}</strong></td>
                  <td>{row.unit}</td>
                  <td>
                    <span className="badge badge-primary">Tally stock</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
