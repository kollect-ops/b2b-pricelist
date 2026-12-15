import { applyD1Migrations, env } from 'cloudflare:test';
import { beforeEach } from 'vitest';

const testEnv = env as unknown as { DB: D1Database; TEST_MIGRATIONS: Parameters<typeof applyD1Migrations>[1] };
await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS);

beforeEach(async () => {
  await testEnv.DB.batch(['order_events', 'order_items', 'orders', 'settings', 'pricelist_links', 'pricelist_requests'].map((t) => testEnv.DB.prepare(`DELETE FROM ${t}`)));
});
