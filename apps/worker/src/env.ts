export interface WorkerEnv {
  Bindings: {
    DB: D1Database;
    AI?: Ai;
    APP_ENV: string;
    APP_VERSION: string;
    ALLOWED_ORIGINS: string;
  };
  Variables: {
    requestId: string;
  };
}
