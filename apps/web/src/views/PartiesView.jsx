import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getOpenBills } from '../api.js';
import {
  AGING_CHIPS,
  classifyAgingBucket,
  formatINR,
  formatIST,
  sortBills,
} from '../utils.js';
import { StatePanel, renderApiFailure } from '../components/StatePanel.jsx';

export function PartiesView({ actor, token, company, params, onUpdateParams }) {
  const party = params.party || 'D01';
  const agingFilter = params.aging || 'all';

  const [partyInput, setPartyInput] = useState(party);

  useEffect(() => {
    setPartyInput(party);
  }, [party]);

  const query = useQuery({
    queryKey: [actor, company, 'open-bills', party],
    queryFn: ({ signal }) => getOpenBills({ token, company, party, signal }),
    enabled: Boolean(actor && token && company && party),
  });

  function handleSubmit(e) {
    e.preventDefault();
    const nextParty = partyInput.trim() || 'D01';
    onUpdateParams({ party: nextParty, aging: agingFilter === 'all' ? '' : agingFilter });
  }

  function selectAging(chipId) {
    onUpdateParams({ party, aging: chipId === 'all' ? '' : chipId });
  }

  const businessDate = query.data?.meta?.date;
  const sortedBills = query.data ? sortBills(query.data.items) : [];
  const enriched = sortedBills.map((bill) => ({
    ...bill,
    aging: classifyAgingBucket(bill.due, businessDate),
  }));

  const visibleBills =
    agingFilter === 'all'
      ? enriched
      : enriched.filter((bill) => bill.aging.bucket === agingFilter);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Parties · {party}</h1>
          <p className="page-subtitle">
            {query.data?.meta ? (
              <>
                Open bills aged against <strong>{query.data.meta.date}</strong> · Cutoff{' '}
                <span className="tabular">{formatIST(query.data.meta.cutoff)}</span>
              </>
            ) : (
              'Sorted oldest due date first; Due today is labeled separately from Overdue.'
            )}
          </p>
        </div>
        {query.isFetching && !query.isPending && (
          <span className="badge badge-primary">Refreshing…</span>
        )}
      </div>

      <form className="card filter-bar" onSubmit={handleSubmit}>
        <label className="filter-group">
          <span>Party code</span>
          <input
            className="input"
            type="text"
            value={partyInput}
            placeholder="D01"
            onChange={(e) => setPartyInput(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn-primary">
          Load open bills
        </button>
      </form>

      <div className="chip-row" role="group" aria-label="Aging filter">
        {AGING_CHIPS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={`chip${agingFilter === chip.id ? ' active' : ''}`}
            aria-pressed={agingFilter === chip.id}
            onClick={() => selectAging(chip.id)}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {query.isPending ? (
        <StatePanel title="Loading open bills..." message={`Fetching bills for party ${party}.`} />
      ) : query.isError ? (
        renderApiFailure(query.error, {
          fallbackTitle: 'Could not load bills',
          onRetry: () => query.refetch(),
        })
      ) : visibleBills.length === 0 ? (
        <StatePanel
          title="No open bills"
          message={
            agingFilter === 'all'
              ? `Party ${party} has no open bills in this snapshot.`
              : `No open bills match the "${AGING_CHIPS.find((c) => c.id === agingFilter)?.label ?? agingFilter}" bucket.`
          }
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Reference</th>
                <th>Issued</th>
                <th>Due date</th>
                <th>Status</th>
                <th className="num-col">Open balance</th>
              </tr>
            </thead>
            <tbody>
              {visibleBills.map((bill) => (
                <tr key={bill.key}>
                  <td><strong>{bill.reference}</strong></td>
                  <td className="tabular">{bill.issued}</td>
                  <td className="tabular">{bill.due ?? '—'}</td>
                  <td>
                    <span className={`badge badge-${bill.aging.tone}`}>
                      {bill.aging.label}
                    </span>
                  </td>
                  <td className="num-col tabular"><strong>{formatINR(bill.open)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
