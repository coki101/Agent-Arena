import type { ErrorHandler } from 'hono';
import type { WorkerEnv } from '../../env.js';
import { log } from '../../utils/logger.js';
import { failure } from '../../utils/responses.js';

export const handleError: ErrorHandler<WorkerEnv> = (error, c) => {
  log({
    level: 'error',
    message: 'unhandled request error',
    requestId: c.get('requestId'),
    errorName: error.name,
    errorMessage: error.message,
  });

  return failure(c, 'INTERNAL_ERROR', 'An unexpected server error occurred.', 500);
};
