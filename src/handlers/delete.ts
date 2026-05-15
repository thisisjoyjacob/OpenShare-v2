import type { Context } from 'hono';
import type { Bindings } from '../index';
import { looksLikeId } from '../lib/id';

type Ctx = Context<{ Bindings: Bindings }>;

export async function handleOwnerDelete(c: Ctx): Promise<Response> {
  const id = c.req.param('id');
  if (!looksLikeId(id)) return c.text('not found\n', 404);

  const ownerToken = c.req.header('X-Owner-Token');
  if (!ownerToken) return c.text('X-Owner-Token header required\n', 401);

  // Single query: verify token + get storage key. The owner_token column is
  // indexed, but the equality check still leaks timing — acceptable for a
  // 256-bit random secret.
  const row = await c.env.DB.prepare(
    `select storage_key from files
      where id = ?1 and deleted_at is null and owner_token = ?2`,
  ).bind(id, ownerToken).first<{ storage_key: string }>();

  if (!row) return c.text('not found or wrong owner token\n', 404);

  // Mark deleted first so a concurrent download can't claim the file. Then
  // delete the R2 object; if that fails, the cleanup cron will retry via the
  // deleted_at filter (no — actually cleanup skips deleted_at-set rows. Orphan
  // R2 objects rely on bucket lifecycle as a backstop).
  await c.env.DB.prepare(
    `update files set deleted_at = unixepoch() where id = ?1`,
  ).bind(id).run();

  c.executionCtx.waitUntil(
    c.env.BUCKET.delete(row.storage_key).catch((err) => {
      console.error('owner-delete: R2 delete failed', err);
    }),
  );

  return c.text('deleted\n');
}
