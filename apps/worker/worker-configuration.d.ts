/// <reference types="@cloudflare/workers-types" />

interface Env {
  DB: D1Database;
  AI?: Ai;
  APP_ENV: string;
  APP_VERSION: string;
  ALLOWED_ORIGINS: string;
}
