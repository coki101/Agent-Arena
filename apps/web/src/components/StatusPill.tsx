import type { ProviderOperationalStatus } from '@agent-arena/shared';

type StatusPillStatus =
  | 'healthy'
  | 'degraded'
  | 'unavailable'
  | 'pending'
  | 'active'
  | 'disabled'
  | ProviderOperationalStatus;

interface StatusPillProps {
  status: StatusPillStatus;
}

const labels: Record<StatusPillStatus, string> = {
  healthy: 'Operational',
  degraded: 'Degraded',
  unavailable: 'Unavailable',
  pending: 'Pending',
  active: 'Active',
  disabled: 'Disabled',
  missing_credentials: 'Missing credentials',
  rate_limited: 'Rate limited',
  unknown: 'Unknown',
};

const cssStatus = (status: StatusPillStatus): string => {
  if (status === 'missing_credentials') return 'missing-credentials';
  if (status === 'rate_limited') return 'rate-limited';
  if (status === 'unknown') return 'unknown';
  return status;
};

export function StatusPill({ status }: StatusPillProps) {
  return (
    <span className={'status-pill status-' + cssStatus(status)}>
      <span className="status-dot" />
      {labels[status]}
    </span>
  );
}
