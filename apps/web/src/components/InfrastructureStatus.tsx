import { useEffect, useState } from 'react';
import type { SystemStatus } from '@agent-arena/shared';
import { getSystemStatus } from '../lib/api.js';
import { StatusPill } from './StatusPill.js';

interface InfrastructureStatusProps {
  detailed?: boolean;
}

export function InfrastructureStatus({ detailed = false }: InfrastructureStatusProps) {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const refresh = async () => {
      try {
        const nextStatus = await getSystemStatus();
        if (mounted) {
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

  return (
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
  );
}
