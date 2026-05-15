import type { Bindings } from '../index';

const BACKUP_PREFIX = '_backups/';
const RETENTION_DAYS = 30;
const TABLES = ['files', 'abuse_reports'] as const;

export async function runBackup(env: Bindings): Promise<{ written: string; size: number; cleaned: number }> {
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const key = `${BACKUP_PREFIX}${today}.json`;

  const dump: Record<string, unknown[]> = {};
  for (const table of TABLES) {
    const r = await env.DB.prepare(`select * from ${table}`).all();
    dump[table] = r.results ?? [];
  }

  const payload = JSON.stringify({
    schema_version: 1,
    taken_at: new Date().toISOString(),
    tables: dump,
  });

  await env.BUCKET.put(key, payload, {
    httpMetadata: { contentType: 'application/json' },
  });

  // Retention: delete _backups/ files older than RETENTION_DAYS
  let cleaned = 0;
  try {
    const listed = await env.BUCKET.list({ prefix: BACKUP_PREFIX });
    const cutoffMs = Date.now() - RETENTION_DAYS * 86400 * 1000;
    const stale = listed.objects
      .filter((o) => o.uploaded.getTime() < cutoffMs)
      .map((o) => o.key);
    if (stale.length > 0) {
      await env.BUCKET.delete(stale);
      cleaned = stale.length;
    }
  } catch (err) {
    console.error('backup retention sweep failed', err);
  }

  console.log(`backup: wrote ${key} (${payload.length} bytes), pruned ${cleaned} old`);
  return { written: key, size: payload.length, cleaned };
}
