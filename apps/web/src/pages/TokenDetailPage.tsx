import { useEffect, useState } from 'react';
import type { AgentSignal, OhlcvCandle, TokenDetailWithSnapshot } from '@agent-arena/shared';
import { getPoolOhlcv, getToken, getTokenAgentSignals, getTokenPredictions } from '../lib/api.js';
import type { TokenPrediction } from '../lib/api.js';
import { StatusPill } from '../components/StatusPill.js';

interface TokenDetailPageProps {
  mintAddress: string;
  onBack: () => void;
}

const money = (value: number | null): string => {
  if (value === null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: value < 1 ? 8 : 2,
  }).format(value);
};

const shortAddress = (value: string | null): string =>
  value ? `${value.slice(0, 7)}…${value.slice(-7)}` : '—';

const dateLabel = (value: string | null): string =>
  value ? new Date(value).toLocaleString() : 'Not reported';

export function TokenDetailPage({ mintAddress, onBack }: TokenDetailPageProps) {
  const [detailResult, setDetailResult] = useState<{
    mintAddress: string;
    detail: TokenDetailWithSnapshot | null;
    error: string | null;
  } | null>(null);
  const [ohlcvResult, setOhlcvResult] = useState<{
    requestKey: string;
    candles: OhlcvCandle[];
    error: string | null;
  } | null>(null);
  const [timeframe, setTimeframe] = useState('minute_5');
  const [activityResult, setActivityResult] = useState<{ mintAddress: string; signals: AgentSignal[]; predictions: TokenPrediction[]; error: string | null } | null>(null);

  const loading = detailResult?.mintAddress !== mintAddress;
  const detail = loading ? null : detailResult?.detail ?? null;
  const error = loading ? null : detailResult?.error ?? null;
  const primaryPoolAddress = detail?.pools.find((pool) => pool.isPrimary)?.poolAddress ?? null;
  const ohlcvRequestKey = primaryPoolAddress
    ? JSON.stringify([mintAddress, primaryPoolAddress, timeframe])
    : null;
  const currentOhlcv = ohlcvRequestKey && ohlcvResult?.requestKey === ohlcvRequestKey
    ? ohlcvResult
    : null;
  const candles = currentOhlcv?.candles ?? [];
  const ohlcvError = currentOhlcv?.error ?? null;
  const ohlcvLoading = ohlcvRequestKey !== null && currentOhlcv === null;
  const activityLoading = activityResult?.mintAddress !== mintAddress;
  const activity = activityLoading ? null : activityResult;
  const signals = activity?.signals ?? [];
  const predictions = activity?.predictions ?? [];

  useEffect(() => {
    let active = true;
    void getToken(mintAddress)
      .then((result) => {
        if (active) setDetailResult({ mintAddress, detail: result, error: null });
      })
      .catch((reason: unknown) => {
        if (active) {
          setDetailResult({
            mintAddress,
            detail: null,
            error: reason instanceof Error ? reason.message : 'Token detail could not be loaded.',
          });
        }
      });
    return () => { active = false; };
  }, [mintAddress]);

  useEffect(() => {
    let active = true;
    void Promise.all([getTokenAgentSignals(mintAddress, 25), getTokenPredictions(mintAddress, 50)])
      .then(([signals, predictions]) => {
        if (active) setActivityResult({ mintAddress, signals, predictions, error: null });
      })
      .catch((reason: unknown) => {
        if (active) setActivityResult({ mintAddress, signals: [], predictions: [], error: reason instanceof Error ? reason.message : 'Agent activity could not be loaded.' });
      });
    return () => { active = false; };
  }, [mintAddress]);
  useEffect(() => {
    if (!primaryPoolAddress) return;

    let active = true;
    const requestKey = JSON.stringify([mintAddress, primaryPoolAddress, timeframe]);
    void getPoolOhlcv(primaryPoolAddress, {
      mint: mintAddress,
      timeframe,
      limit: 100,
    })
      .then((result) => {
        if (active) {
          setOhlcvResult({ requestKey, candles: result.items, error: null });
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setOhlcvResult({
            requestKey,
            candles: [],
            error: reason instanceof Error ? reason.message : 'OHLCV data could not be loaded.',
          });
        }
      });
    return () => { active = false; };
  }, [mintAddress, primaryPoolAddress, timeframe]);

  if (loading) {
    return (
      <div className="page-enter panel flex min-h-48 items-center justify-center gap-3 p-6">
        <span className="loading-ring" />
        <span className="text-sm text-slate-400">Loading persisted token detail…</span>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="page-enter">
        <button type="button" className="primary-button mb-5" onClick={onBack}>Back to Discover</button>
        <div className="panel border border-red-500/20 p-5" role="alert">
          <p className="eyebrow text-red-300">TOKEN DETAIL</p>
          <h1 className="mt-2 text-lg font-semibold text-slate-200">Token data unavailable</h1>
          <p className="mt-2 break-all text-sm text-slate-500">{error ?? 'No token record exists for this mint.'}</p>
        </div>
      </div>
    );
  }

  const snapshot = detail.latestSnapshot;
  const market = snapshot?.market.market ?? null;

  return (
    <div className="page-enter">
      <button type="button" className="primary-button mb-5" onClick={onBack}>← Back to Discover</button>
      <div className="page-heading">
        <div>
          <p className="eyebrow">SOLANA TOKEN / DETAIL</p>
          <h1 className="page-title">{detail.token.symbol ?? detail.token.name ?? 'Unknown token'}</h1>
          <p className="page-description break-all font-mono">{detail.token.mintAddress}</p>
        </div>
        <StatusPill status={detail.token.validationStatus === 'valid' ? 'healthy' : detail.token.validationStatus === 'invalid' ? 'unavailable' : 'pending'} />
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        {[
          { label: 'Price USD', value: money(market?.priceUsd ?? null) },
          { label: 'Liquidity USD', value: money(market?.liquidityUsd ?? null) },
          { label: 'Market cap', value: money(market?.marketCapUsd ?? null) },
          { label: 'FDV', value: money(market?.fdvUsd ?? null) },
        ].map((item) => (
          <div className="panel p-4" key={item.label}>
            <p className="eyebrow">{item.label}</p>
            <p className="mt-2 font-mono text-lg tabular-nums text-slate-100">{item.value}</p>
          </div>
        ))}
      </div>

      <section className="panel mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title">Agent Arena activity</h2>
          <span className="text-xs text-slate-500">{signals.length} signals · {predictions.length} predictions</span>
        </div>
        {activityLoading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-500"><span className="loading-ring" />Loading agent decisions…</div>
        ) : activity?.error ? (
          <p className="mt-4 text-sm text-red-300" role="alert">{activity.error}</p>
        ) : (
          <div className="mt-4 grid gap-5 xl:grid-cols-2">
            <div>
              <p className="eyebrow">LATEST AGENT SIGNALS</p>
              {signals.length === 0 ? <p className="mt-3 text-xs text-slate-500">No agent signals have been recorded for this token.</p> : (
                <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[430px] text-left text-xs">
                  <thead className="text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="py-2">Agent</th><th className="py-2">Action</th><th className="py-2 text-right">Score</th><th className="py-2 text-right">Confidence</th></tr></thead>
                  <tbody className="divide-y divide-slate-800/60">{signals.map((signal) => (
                    <tr key={signal.id}>
                      <td className="py-2 text-slate-300">{signal.agentId}</td>
                      <td className={`py-2 font-semibold uppercase ${signal.action === 'bullish' ? 'text-emerald-300' : signal.action === 'bearish' ? 'text-rose-300' : signal.action === 'abstain' ? 'text-amber-300' : 'text-slate-400'}`}>{signal.action}</td>
                      <td className="py-2 text-right font-mono text-slate-300">{signal.score.toFixed(1)}</td>
                      <td className="py-2 text-right font-mono text-slate-400">{signal.confidence.toFixed(1)}%</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
              {signals[0] && <p className="mt-2 text-[10px] leading-5 text-slate-600">{signals[0].reasonCodes.join(" · ")}</p>}
            </div>
            <div>
              <p className="eyebrow">DIRECTIONAL PREDICTIONS</p>
              {predictions.length === 0 ? <p className="mt-3 text-xs text-slate-500">No eligible directional predictions have been created yet.</p> : (
                <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[500px] text-left text-xs">
                  <thead className="text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="py-2">Agent</th><th className="py-2">Horizon</th><th className="py-2">Direction</th><th className="py-2">Outcome</th><th className="py-2 text-right">Move</th></tr></thead>
                  <tbody className="divide-y divide-slate-800/60">{predictions.map((prediction) => (
                    <tr key={prediction.id}>
                      <td className="py-2 text-slate-300">{prediction.agentId}</td>
                      <td className="py-2 text-slate-400">{prediction.horizonSeconds >= 3600 ? `${prediction.horizonSeconds / 3600}h` : `${prediction.horizonSeconds / 60}m`}</td>
                      <td className={`py-2 uppercase ${prediction.direction === 'bullish' ? 'text-emerald-300' : 'text-rose-300'}`}>{prediction.direction}</td>
                      <td className="py-2 capitalize text-slate-400">{prediction.outcome ?? "pending"}</td>
                      <td className={`py-2 text-right font-mono ${(prediction.directionalMovePct ?? 0) >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{prediction.directionalMovePct === null ? '—' : `${prediction.directionalMovePct >= 0 ? '+' : ''}${prediction.directionalMovePct.toFixed(2)}%`}</td>
                    </tr>
                  ))}</tbody>
                </table></div>
              )}
            </div>
          </div>
        )}
      </section>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="panel p-5">
          <h2 className="section-title">Token identity</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 text-xs">
            <div><dt className="text-slate-500">Name</dt><dd className="mt-1 text-slate-200">{detail.token.name ?? 'Not reported'}</dd></div>
            <div><dt className="text-slate-500">Symbol</dt><dd className="mt-1 text-slate-200">{detail.token.symbol ?? 'Not reported'}</dd></div>
            <div><dt className="text-slate-500">Decimals</dt><dd className="mt-1 text-slate-200">{detail.token.decimals ?? 'Not verified'}</dd></div>
            <div><dt className="text-slate-500">Token program</dt><dd className="mt-1 break-all text-slate-200">{detail.token.tokenProgram ?? 'Not verified'}</dd></div>
            <div><dt className="text-slate-500">Validation</dt><dd className="mt-1 text-slate-200">{detail.token.validationStatus}</dd></div>
            <div><dt className="text-slate-500">Validated at</dt><dd className="mt-1 text-slate-200">{dateLabel(detail.token.validatedAt)}</dd></div>
          </dl>
        </section>

        <section className="panel p-5">
          <h2 className="section-title">Snapshot provenance</h2>
          {snapshot ? (
            <>
              <dl className="mt-4 grid grid-cols-2 gap-4 text-xs">
                <div><dt className="text-slate-500">Selected display source</dt><dd className="mt-1 text-slate-200">{snapshot.provenance.provider}</dd></div>
                <div><dt className="text-slate-500">Primary pool</dt><dd className="mt-1 font-mono text-slate-200">{shortAddress(snapshot.poolAddress)}</dd></div>
                <div><dt className="text-slate-500">Captured at</dt><dd className="mt-1 text-slate-200">{dateLabel(snapshot.capturedAt)}</dd></div>
                <div><dt className="text-slate-500">Snapshot schema</dt><dd className="mt-1 font-mono text-slate-200">{snapshot.schemaVersion}</dd></div>
                <div><dt className="text-slate-500">Block ID</dt><dd className="mt-1 text-slate-200">{snapshot.provenance.blockId ?? 'Not reported'}</dd></div>
                <div className="col-span-2"><dt className="text-slate-500">Quality</dt><dd className="mt-1 flex flex-wrap items-center gap-2"><StatusPill status={snapshot.qualityStatus === 'valid' ? 'healthy' : snapshot.qualityStatus === 'conflicted' || snapshot.qualityStatus === 'invalid' ? 'unavailable' : 'degraded'} />{snapshot.qualityFlags.length ? snapshot.qualityFlags.join(', ') : 'No quality flags reported'}</dd></div>
              </dl>
              <div className="mt-5 border-t border-slate-800 pt-4">
                <p className="eyebrow">FROZEN SOURCE INPUTS</p>
                {snapshot.sourceObservations.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">No per-provider observation inputs were stored in this snapshot.</p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-xs">
                      <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                        <tr><th className="py-2">Provider</th><th className="py-2 text-right">Price USD</th><th className="py-2">Pool</th><th className="py-2">Quality</th><th className="py-2">Fetched</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60">
                        {snapshot.sourceObservations.map((source, index) => (
                          <tr key={`${source.provider}:${source.poolAddress ?? 'spot'}:${source.fetchedAt}:${index}`}>
                            <td className="py-2 capitalize text-slate-300">{source.provider}</td>
                            <td className="py-2 text-right font-mono text-slate-200">{money(source.priceUsd)}</td>
                            <td className="py-2 font-mono text-slate-500">{shortAddress(source.poolAddress)}</td>
                            <td className="py-2 text-slate-400">{source.qualityStatus}</td>
                            <td className="py-2 text-slate-500">{dateLabel(source.fetchedAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="mt-5 border-t border-slate-800 pt-4">
                <p className="eyebrow">FROZEN ON-CHAIN VALIDATION</p>
                {snapshot.onChainValidation ? (
                  <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                    <div><p className="text-slate-500">Validation</p><p className="mt-1 text-slate-200">{snapshot.onChainValidation.validationStatus}</p></div>
                    <div><p className="text-slate-500">Decimals</p><p className="mt-1 text-slate-200">{snapshot.onChainValidation.decimals ?? 'Not checked'}</p></div>
                    <div className="col-span-2"><p className="text-slate-500">Token program</p><p className="mt-1 break-all font-mono text-slate-300">{snapshot.onChainValidation.tokenProgram ?? 'Not reported'}</p></div>
                    <div className="col-span-2"><p className="text-slate-500">Supply · raw units</p><p className="mt-1 break-all font-mono text-slate-300">{snapshot.onChainValidation.supplyRaw ?? 'Not reported'}</p></div>
                    <div className="col-span-2"><p className="text-slate-500">Mint authority</p><p className="mt-1 break-all font-mono text-slate-300">{snapshot.onChainValidation.mintAuthority ?? 'None / unavailable'}</p></div>
                    <div className="col-span-2"><p className="text-slate-500">Freeze authority</p><p className="mt-1 break-all font-mono text-slate-300">{snapshot.onChainValidation.freezeAuthority ?? 'None / unavailable'}</p></div>
                    {snapshot.onChainValidation.reason && <div className="col-span-2 text-amber-300">Reason: {snapshot.onChainValidation.reason}</div>}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">No on-chain validation was available when this snapshot was captured.</p>
                )}
              </div>
            </>
          ) : (
            <p className="mt-4 text-sm text-slate-500">No frozen market snapshot has been stored for this token.</p>
          )}
        </section>
      </div>

      <section className="panel mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title">Pools</h2>
          <span className="text-xs text-slate-500">{detail.pools.length} persisted pools</span>
        </div>
        {detail.pools.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No pools have been identified for this token.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[650px] text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                <tr><th className="py-2">Pool</th><th className="py-2">DEX</th><th className="py-2">Base mint</th><th className="py-2">Quote mint</th><th className="py-2">Role</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {detail.pools.map((pool) => (
                  <tr key={pool.poolAddress}>
                    <td className="py-3 font-mono text-slate-300">{shortAddress(pool.poolAddress)}</td>
                    <td className="py-3 text-slate-400">{pool.dexId ?? '—'}</td>
                    <td className="py-3 font-mono text-slate-500">{shortAddress(pool.baseMint)}</td>
                    <td className="py-3 font-mono text-slate-500">{shortAddress(pool.quoteMint)}</td>
                    <td className="py-3">{pool.isPrimary ? <StatusPill status="active" /> : <span className="text-slate-500">Additional pool</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel mt-4 p-5">
        <h2 className="section-title">Provider observations</h2>
        {detail.latestObservations.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No market observations have been persisted.</p>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {detail.latestObservations.map((observation) => (
              <div className="rounded-lg border border-slate-800/80 bg-slate-950/30 p-4" key={observation.id}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-200">{observation.provider}</span>
                  <StatusPill status={observation.qualityStatus === 'valid' ? 'healthy' : observation.qualityStatus === 'invalid' ? 'unavailable' : 'degraded'} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                  <div><p className="text-slate-500">Price USD</p><p className="mt-1 font-mono text-slate-200">{money(observation.priceUsd)}</p></div>
                  <div><p className="text-slate-500">Liquidity</p><p className="mt-1 font-mono text-slate-200">{money(observation.liquidityUsd)}</p></div>
                  <div><p className="text-slate-500">Observed</p><p className="mt-1 text-slate-400">{dateLabel(observation.fetchedAt)}</p></div>
                  <div><p className="text-slate-500">Block</p><p className="mt-1 text-slate-400">{observation.blockId ?? 'Not reported'}</p></div>
                </div>
                {observation.qualityFlags.length > 0 && <p className="mt-3 text-[10px] text-amber-300">{observation.qualityFlags.join(', ')}</p>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title">Historical OHLCV</h2>
          <label className="flex items-center gap-2 text-xs text-slate-400">
            Timeframe
            <select
              aria-label="OHLCV timeframe"
              value={timeframe}
              onChange={(event) => setTimeframe(event.target.value)}
              className="rounded-md border border-slate-700/70 bg-slate-950/60 px-2 py-2 text-xs text-slate-200"
            >
              <option value="minute_1">1 minute</option>
              <option value="minute_5">5 minutes</option>
              <option value="minute_15">15 minutes</option>
              <option value="hour_1">1 hour</option>
              <option value="hour_4">4 hours</option>
              <option value="day_1">1 day</option>
            </select>
          </label>
        </div>
        {!primaryPoolAddress ? (
          <p className="mt-4 text-sm text-slate-500">No primary pool is selected. OHLCV is not requested.</p>
        ) : ohlcvLoading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-slate-500"><span className="loading-ring" />Loading stored candles…</div>
        ) : ohlcvError ? (
          <p className="mt-4 text-sm text-red-300" role="alert">{ohlcvError}</p>
        ) : candles.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No observed candles have been stored for this pool and timeframe.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                <tr><th className="py-2">Timestamp</th><th className="py-2">Open</th><th className="py-2">High</th><th className="py-2">Low</th><th className="py-2">Close</th><th className="py-2">Volume</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {candles.map((candle) => (
                  <tr key={candle.timestamp}>
                    <td className="py-3 text-slate-400">{new Date(candle.timestamp * 1000).toLocaleString()}</td>
                    <td className="py-3 font-mono text-slate-300">{money(candle.open)}</td>
                    <td className="py-3 font-mono text-slate-300">{money(candle.high)}</td>
                    <td className="py-3 font-mono text-slate-300">{money(candle.low)}</td>
                    <td className="py-3 font-mono text-slate-300">{money(candle.close)}</td>
                    <td className="py-3 font-mono text-slate-300">{money(candle.volume)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-[10px] text-slate-600">Candles are provider observations. Missing intervals are not interpolated.</p>
      </section>

      <section className="panel mt-4 p-5">
        <h2 className="section-title">Discovery provenance</h2>
        {detail.sources.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No discovery source has been recorded.</p>
        ) : (
          <div className="mt-4 flex flex-wrap gap-2">
            {detail.sources.map((source) => (
              <span key={`${source.provider}:${source.discoveryType}`} className="status-pill status-pending">
                {source.provider} · {source.discoveryType}{source.isPromoted ? ' · promotional' : ''}
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
