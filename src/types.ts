export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ORDER_LIMITER: RateLimit;
  API_LIMITER: RateLimit;
  LINK_LIMITER: RateLimit;
  ENVIRONMENT: string;
  CATALOG_SHEET_ID: string;
  ORDER_SENDER: string;
  ORDER_RECIPIENTS: string;
  ACCESS_TEAM_DOMAIN: string;
  ADMIN_ACCESS_AUD: string;
  CUSTOMER_ACCESS: string;
  CUSTOMER_ACCESS_AUD: string;
  TURNSTILE_SITE_KEY: string;
  USD_HOSTS: string;
  PRICELIST_EMAILS: string;
  PRICELIST_ALERT_TO: string;
  // Secrets
  GOOGLE_SERVICE_ACCOUNT?: string;
  TURNSTILE_SECRET?: string;
  /** Local development only: skip Cloudflare Access and act as DEV_USER_EMAIL. Ignored in production. */
  DEV_AUTH?: string;
  DEV_USER_EMAIL?: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { customerEmail: string | null; adminEmail: string };
};
