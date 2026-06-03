// Integration test for the cleanup cron: expired/exhausted files are removed
// from both R2 and D1; live files survive.
import { env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { runCleanup } from '../../src/cron/cleanup';
import { insertFile } from '../../src/lib/db';

async function seed(
  id: string,
  expiresAt: number,
  overrides: Partial<{ max_downloads: number; downloads_used: number }> = {},
): Promise<string> {
  const key = `${id}/f.txt`;
  await env.BUCKET.put(key, 'data');
  await insertFile(env as never, {
    id,
    storage_key: key,
    original_name: 'f.txt',
    size_bytes: 4,
    content_type: 'text/plain',
    max_downloads: overrides.max_downloads ?? 1,
    expires_at: expiresAt,
    owner_token: 'b'.repeat(64),
    upload_ip_hash: null,
    uploader_ua_class: 'curl',
    password_hash: null,
  });
  if (overrides.downloads_used) {
    await env.DB.prepare('update files set downloads_used = ?2 where id = ?1')
      .bind(id, overrides.downloads_used).run();
  }
  return key;
}

async function isDeleted(id: string): Promise<boolean> {
  const row = await env.DB.prepare('select deleted_at from files where id = ?1')
    .bind(id).first<{ deleted_at: number | null }>();
  return !!row && row.deleted_at !== null;
}

describe('cleanup cron', () => {
  it('removes expired files from R2 and D1, keeps live ones', async () => {
    const now = Math.floor(Date.now() / 1000);
    const expiredKey = await seed('Expired00001', now - 60);          // past expiry
    await seed('LiveFile0001', now + 3600);                            // still valid

    const { deleted } = await runCleanup(env as never);
    expect(deleted).toBeGreaterThanOrEqual(1);

    expect(await isDeleted('Expired00001')).toBe(true);
    expect(await env.BUCKET.get(expiredKey)).toBeNull();
    expect(await isDeleted('LiveFile0001')).toBe(false);
  });

  it('removes download-exhausted files even if not yet expired', async () => {
    const now = Math.floor(Date.now() / 1000);
    await seed('Exhausted001', now + 3600, { max_downloads: 1, downloads_used: 1 });

    await runCleanup(env as never);
    expect(await isDeleted('Exhausted001')).toBe(true);
  });
});
