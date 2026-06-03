import {
  defineWorkersConfig,
  readD1Migrations,
} from '@cloudflare/vitest-pool-workers/config';

// Read the D1 migrations once and hand them to each test worker so the setup
// file can apply them to the in-memory test DB before any test runs.
const migrations = await readD1Migrations('./migrations');

export default defineWorkersConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['./tests/integration/apply-migrations.ts'],
    poolOptions: {
      workers: {
        wrangler: { configPath: './wrangler.toml' },
        miniflare: {
          // Secrets aren't in wrangler.toml; supply test values + migrations.
          bindings: {
            ADMIN_TOKEN: 'test-admin-token-0123456789abcdef',
            IP_HASH_SALT: 'test-ip-hash-salt',
            TEST_MIGRATIONS: migrations,
          },
        },
      },
    },
  },
});
