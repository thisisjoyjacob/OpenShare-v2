import type { Bindings } from '../index';

const BATCH_SIZE = 100;

export async function runCleanup(env: Bindings): Promise<{ deleted: number }> {
  const rows = await env.DB.prepare(
    `select id, storage_key from files
      where deleted_at is null
        and (
          expires_at <= unixepoch()
          or (max_downloads != 0 and downloads_used >= max_downloads)
        )
      limit ?1`,
  ).bind(BATCH_SIZE).all<{ id: string; storage_key: string }>();

  const expired = rows.results ?? [];
  if (expired.length === 0) return { deleted: 0 };

  // R2 batch delete (single API call for up to 1000 keys)
  const keys = expired.map((r) => r.storage_key);
  try {
    await env.BUCKET.delete(keys);
  } catch (err) {
    console.error('cleanup: R2 batch delete failed', err);
    // Continue — we'd rather mark deleted in D1 to avoid re-processing forever.
    // Orphaned R2 objects can be swept by R2 lifecycle rules as a backstop.
  }

  const ids = expired.map((r) => r.id);
  const placeholders = ids.map((_, i) => `?${i + 1}`).join(',');
  await env.DB.prepare(
    `update files set deleted_at = unixepoch() where id in (${placeholders})`,
  ).bind(...ids).run();

  console.log(`cleanup: removed ${expired.length} expired files`);
  return { deleted: expired.length };
}
