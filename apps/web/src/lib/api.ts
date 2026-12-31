import type { Agent, ApiResponse, SystemStatus } from '@agent-arena/shared';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

const request = async <T>(path: string): Promise<T> => {
  const response = await fetch(API_BASE_URL + path, {
    headers: { Accept: 'application/json' },
  });

  const payload = (await response.json()) as ApiResponse<T>;

  if (!response.ok || !payload.ok) {
    const message = payload.ok ? 'The API request failed.' : payload.error.message;
    throw new Error(message);
  }

  return payload.data;
};

export const getSystemStatus = (): Promise<SystemStatus> =>
  request<SystemStatus>('/api/system/status');

export const getAgents = (): Promise<Agent[]> => request<Agent[]>('/api/agents');
