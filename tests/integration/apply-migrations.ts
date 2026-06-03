// Applies the real D1 schema to the per-worker test database before each suite.
// Runs for every test file (harmless for the pure-unit suites, required for the
// integration suites that touch env.DB).
import { applyD1Migrations, env } from 'cloudflare:test';
import { beforeAll } from 'vitest';

beforeAll(async () => {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
});
