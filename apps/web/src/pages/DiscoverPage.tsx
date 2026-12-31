import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { TokenListItem } from '@agent-arena/shared';
import { getTokens } from '../lib/api.js';

interface DiscoverPageProps {
  onNavigate: (path: string) => void;
}

const money = (value: number | null): string => {
  if (value === null || !Number.isFinite(value)) return '—';
  if (value === 0) return '$0';
  if (Math.abs(value) < 0.000001) return `$${value.toExponential(3)}`;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: value < 1 ? 8 : 2,
  }).format(value);
};

const shortAddress = (value: string | null): string =>
  value ? `${value.slice(0, 5)}…${value.slice(-5)}` : '—';

const dateLabel = (value: string | null): string =>
  value ? new Date(value).toLocaleString() : 'No observation';

export function DiscoverPage({ onNavigate }: DiscoverPageProps) {
  const [items, setItems] = useState<TokenListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [sort, setSort] = useState<'last_seen' | 'liquidity' | 'volume'>('last_seen');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [loadedQueryKey, setLoadedQueryKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const limit = 25;
  const queryKey = JSON.stringify([limit, offset, sort, order, search]);
  const loading = loadedQueryKey !== queryKey;

  useEffect(() => {
    let active = true;
    void getTokens({ limit, offset, sort, order, search: search || undefined })
      .then((result) => {
        if (!active) return;
        setItems(result.items);
        setTotal(result.pagination.total);
        setError(null);
        setLoadedQueryKey(queryKey);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(reason instanceof Error ? reason.message : 'Unable to load persisted token records.');
        setItems([]);
        setTotal(0);
        setLoadedQueryKey(queryKey);
      })
      ;

    return () => {
      active = false;
    };
  }, [limit, offset, sort, order, search, queryKey]);

  const pageNumber = Math.floor(offset / limit) + 1;
  const pageCount = Math.max(1, Math.ceil(total / limit));

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setOffset(0);
    setSearch(searchInput.trim());
  };

  const selectSort = (value: string) => {
    if (value === 'last_seen' || value === 'liquidity' || value === 'volume') {
      setSort(value);
      setOffset(0);
    }
  };

  return (
    <div className="page-enter">
      <div className="page-heading">
        <div>
          <p className="eyebrow">RESEARCH / 03</p>
          <h1 className="page-title">Discover</h1>
          <p className="page-description">Persisted Solana token candidates and provider observations. No synthetic market values are shown.</p>
        </div>
        <span className="phase-label">LIVE DATA</span>
      </div>

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">DISCOVERED TOKENS</p>
          <p className="mt-1 text-2xl font-semibold text-slate-100 tabular-nums">{total.toLocaleString()}</p>
          <p className="mt-1 text-xs text-slate-500">Records persisted in D1</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={submitSearch} className="flex items-center gap-2">
            <label className="sr-only" htmlFor="token-search">Search tokens</label>
            <input
              id="token-search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search name, symbol or mint"
              className="min-w-52 rounded-md border border-slate-700/70 bg-slate-950/60 px-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500/60"
              maxLength={64}
            />
            <button type="submit" className="primary-button">Search</button>
          </form>
          <label className="flex items-center gap-2 text-xs text-slate-400">
            Sort
            <select
              aria-label="Sort tokens"
              value={sort}
              onChange={(event) => selectSort(event.target.value)}
              className="rounded-md border border-slate-700/70 bg-slate-950/60 px-2 py-2 text-xs text-slate-200"
            >
              <option value="last_seen">Recently seen</option>
              <option value="liquidity">Liquidity</option>
              <option value="volume">24h volume</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => setOrder((current) => current === 'desc' ? 'asc' : 'desc')}
            className="primary-button"
            aria-label="Toggle sort order"
          >
            {order === 'desc' ? 'Descending' : 'Ascending'}
          </button>
        </div>
      </div>

      {error && (
        <div className="panel mb-4 border border-red-500/20 p-4" role="alert">
          <p className="text-sm font-semibold text-red-300">Token data unavailable</p>
          <p className="mt-1 break-words text-xs text-slate-400">{error}</p>
        </div>
      )}

      {loading ? (
        <div className="panel flex min-h-44 items-center justify-center gap-3 p-6" aria-live="polite">
          <span className="loading-ring" />
          <span className="text-sm text-slate-400">Loading persisted token records…</span>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-panel">
          <div className="empty-glyph">⌕</div>
          <p className="eyebrow">{error ? 'API UNAVAILABLE' : 'NO PERSISTED CANDIDATES'}</p>
          <h2 className="mt-3 text-lg font-semibold text-slate-200">No token candidates yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
            {error
              ? 'The market data API could not be queried. Check System Status for provider and database health.'
              : 'No Solana token candidates have been persisted by discovery. This view does not fill gaps with mock market data.'}
          </p>
          <button type="button" className="primary-button mt-5" onClick={() => onNavigate('/system-status')}>
            Check provider status
          </button>
        </div>
      ) : (
        <>
          <div className="panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-xs">
                <thead className="border-b border-slate-800/80 bg-slate-950/50 text-[10px] uppercase tracking-[0.12em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Token</th>
                    <th className="px-4 py-3 font-semibold">Price USD</th>
                    <th className="px-4 py-3 font-semibold">Liquidity</th>
                    <th className="px-4 py-3 font-semibold">Volume 24h</th>
                    <th className="px-4 py-3 font-semibold">Primary pool</th>
                    <th className="px-4 py-3 font-semibold">DEX</th>
                    <th className="px-4 py-3 font-semibold">Quality</th>
                    <th className="px-4 py-3 font-semibold">Last observation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {items.map((token) => (
                    <tr key={token.mintAddress} className="transition-colors hover:bg-slate-900/45">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          className="text-left"
                          onClick={() => onNavigate(`/tokens/${encodeURIComponent(token.mintAddress)}`)}
                        >
                          <span className="block font-semibold text-slate-200 hover:text-cyan-300">
                            {token.symbol ?? token.name ?? shortAddress(token.mintAddress)}
                          </span>
                          <span className="mt-1 block font-mono text-[10px] text-slate-500">{shortAddress(token.mintAddress)}</span>
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-200">{money(token.priceUsd)}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-300">{money(token.liquidityUsd)}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-300">{money(token.volumeH24)}</td>
                      <td className="px-4 py-3 font-mono text-slate-400">{shortAddress(token.primaryPoolAddress)}</td>
                      <td className="px-4 py-3 text-slate-400">{token.dexId ?? '—'}</td>
                      <td className="px-4 py-3">
                        <span className="status-pill status-pending">{token.qualityStatus ?? 'unobserved'}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{dateLabel(token.lastObservationAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/70 px-4 py-3">
              <span className="text-xs text-slate-500">
                Showing {offset + 1}–{Math.min(offset + items.length, total)} of {total}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="primary-button"
                  disabled={offset === 0}
                  onClick={() => setOffset((current) => Math.max(0, current - limit))}
                >
                  Previous
                </button>
                <span className="text-xs tabular-nums text-slate-500">Page {pageNumber} / {pageCount}</span>
                <button
                  type="button"
                  className="primary-button"
                  disabled={offset + items.length >= total}
                  onClick={() => setOffset((current) => current + limit)}
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
