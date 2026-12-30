interface StatusPillProps {
  status: 'healthy' | 'degraded' | 'unavailable' | 'pending' | 'active' | 'disabled';
}

const labels: Record<StatusPillProps['status'], string> = {
  healthy: 'Operational',
  degraded: 'Degraded',
  unavailable: 'Unavailable',
  pending: 'Pending',
  active: 'Active',
  disabled: 'Disabled',
};

export function StatusPill({ status }: StatusPillProps) {
  return (
    <span className={'status-pill status-' + status}>
      <span className="status-dot" />
      {labels[status]}
    </span>
  );
}
