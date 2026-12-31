import { useEffect, useState } from 'react';
import type { SystemStatus } from '@agent-arena/shared';
import { getSystemStatus } from '../lib/api.js';
import { StatusPill } from './StatusPill.js';

interface InfrastructureStatusProps {
  detailed?: boolean;
}

const providerLabels: Record<string, string> = {
  dexscreener: 'DEX Screener',
  geckoterminal: 'GeckoTerminal',
  jupiter: 'Jupiter Price V3',
  helius: 'Helius RPC',
};

const timeLabel = (value: string | null): string =>
  value ? new Date(value).toLocaleString() : 'No successful request yet';

export function InfrastructureStatus({ detailed = false }: InfrastructureStatusProps) {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let mounted = true;

    const refresh = async () => {
      try {
        const nextStatus = await getSystemStatus();
        if (mounted) {
          setNow(Date.now());
          setStatus(nextStatus);
          setError(null);
        }
      } catch (reason) {
        if (mounted) {
          setStatus(null);
          setError(reason instanceof Error ? reason.message : 'Unable to reach the API.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void refresh();
    const intervalId = window.setInterval(() => void refresh(), 30_000);

    return () => {
      mounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  if (loading) {
    return (
      <div className="panel flex min-h-32 items-center gap-3 p-5" aria-live="polite">
        <span className="loading-ring" />
        <span className="text-sm text-slate-400">Checking infrastructure…</span>
      </div>
    );
  }

  if (error || !status) {
    return (
      <div className="panel border-red-500/20 p-5" role="status">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="eyebrow text-red-300">API CONNECTION</p>
            <p className="mt-2 text-sm text-slate-300">Infrastructure status is unavailable.</p>
            {detailed && <p className="mt-2 break-words text-xs text-slate-500">{error}</p>}
          </div>
          <StatusPill status="unavailable" />
        </div>
      </div>
    );
  }

  const items = [
    { label: 'API Worker', value: status.api.status, detail: status.api.message },
    { label: 'D1 Database', value: status.database.status, detail: status.database.message },
  ] as const;
  const marketData = status.marketData;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        {items.map((item) => (
          <div className="panel p-4" key={item.label}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-200">{item.label}</p>
              <StatusPill status={item.value} />
            </div>
            {detailed && <p className="mt-3 text-xs leading-5 text-slate-500">{item.detail}</p>}
          </div>
        ))}
        <div className="panel p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-slate-200">Workers AI</p>
            <span className="status-pill status-pending">
              <span className="status-dot" />
              {status.workersAI.configured ? 'Configured' : 'Not configured'}
            </span>
          </div>
          {detailed && (
            <p className="mt-3 text-xs leading-5 text-slate-500">
              Binding configuration only. No inference or availability probe was performed.
            </p>
          )}
        </div>
        {detailed && (
          <div className="panel p-4 md:col-span-3">
            <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-500">
              <span>Environment: {status.environment}</span>
              <span>Last checked: {new Date(status.lastCheckedAt).toLocaleString()}</span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <StatusPill status={status.status} />
              <span className="text-xs text-slate-400">System health</span>
            </div>
          </div>
        )}
      </div>

      {detailed && (
        <section className="panel p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="section-title">Market data ingestion</h2>
              <p className="mt-1 text-xs text-slate-500">
                Persisted provider telemetry. Optional credentials are never exposed.
              </p>
            </div>
            <StatusPill status={marketData?.enabled ? 'active' : 'disabled'} />
          </div>

          {marketData ? (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
                {[
                  { label: 'Tokens', value: marketData.tokensCount },
                  { label: 'Pools', value: marketData.poolsCount },
                  { label: 'Observations', value: marketData.observationsCount },
                  { label: 'Discovery', value: marketData.lastRunStatus ?? 'No run yet' },
                ].map((item) => (
                  <div className="rounded-lg border border-slate-800/80 bg-slate-950/30 p-3" key={item.label}>
                    <p className="eyebrow">{item.label}</p>
                    <p className="mt-2 text-lg font-semibold tabular-nums text-slate-100">{item.value}</p>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid gap-3 md:grid-cols-2">
                {marketData.providers.map((provider) => (
                  <div className="rounded-lg border border-slate-800/80 bg-slate-950/30 p-4" key={provider.provider}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-200">{providerLabels[provider.provider] ?? provider.provider}</p>
                      <StatusPill status={provider.status} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <p className="text-slate-500">Credentials</p>
                        <p className="mt-1 text-slate-300">{provider.credentials === 'missing' ? 'Not configured' : provider.credentials === 'present' ? 'Configured' : 'Not required'}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Requests / last hour</p>
                        <p className="mt-1 tabular-nums text-slate-300">{provider.requestsLastHour}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Last success</p>
                        <p className="mt-1 text-slate-400">{timeLabel(provider.lastSuccessAt)}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Rate limits / last hour</p>
                        <p className="mt-1 tabular-nums text-slate-300">{provider.rateLimitsLastHour}</p>
                      </div>
                    </div>
                    {provider.lastErrorCode && (
                      <p className="mt-3 break-all text-[10px] text-amber-300">
                        Last error: {provider.lastErrorCode}{provider.lastStatusCode ? ` (HTTP ${provider.lastStatusCode})` : ''}
                      </p>
                    )}
                    {provider.cooldownUntil && Date.parse(provider.cooldownUntil) > now && (
                      <p className="mt-2 text-[10px] text-amber-300">Cooldown until {new Date(provider.cooldownUntil).toLocaleString()}</p>
                    )}
                  </div>
                ))}
              </div>

              <p className="mt-4 text-[10px] text-slate-600">
                Last ingestion completed: {timeLabel(marketData.lastRunAt)}.
              </p>
            </>
          ) : (
            <p className="mt-4 text-sm text-slate-500">
              Market-data tables are not available yet. Apply the Phase 1 D1 migration before ingestion can run.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
