type LogLevel = 'info' | 'warning' | 'error';

interface LogEntry {
  level: LogLevel;
  message: string;
  requestId?: string;
  [key: string]: unknown;
}

export const log = (entry: LogEntry): void => {
  const output = JSON.stringify({
    timestamp: new Date().toISOString(),
    service: 'agent-arena-worker',
    ...entry,
  });

  if (entry.level === 'error') {
    console.error(output);
    return;
  }

  console.log(output);
};
