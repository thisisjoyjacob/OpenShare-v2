import type { Context } from 'hono';
import type { Bindings } from '../index';
import { looksLikeId } from '../lib/id';
import { getFileMeta } from '../lib/db';
import { hashIP, getClientIP } from '../lib/ip';

type Ctx = Context<{ Bindings: Bindings }>;

const MAX_REASON_LENGTH = 1000;

export async function handleReport(c: Ctx): Promise<Response> {
  const id = c.req.param('id');
  if (!looksLikeId(id)) return c.text('not found\n', 404);

  const meta = await getFileMeta(c.env, id);
  if (!meta) return c.text('not found or expired\n', 404);

  let reason = '';
  const ct = c.req.header('content-type') ?? '';
  if (ct.includes('application/json')) {
    try {
      const body = await c.req.json<{ reason?: string }>();
      reason = String(body.reason ?? '');
    } catch {
      reason = '';
    }
  } else if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
    const body = await c.req.parseBody();
    reason = String(body.reason ?? '');
  } else {
    // Accept reason from query string or X-Reason header as fallback
    const url = new URL(c.req.url);
    reason = url.searchParams.get('reason') ?? c.req.header('X-Reason') ?? '';
  }
  reason = reason.trim().slice(0, MAX_REASON_LENGTH);
  if (!reason) return c.text('reason required\n', 400);

  const reportId = crypto.randomUUID();
  const ipHashValue = await hashIP(getClientIP(c.req.raw.headers), c.env.IP_HASH_SALT);

  await c.env.DB.prepare(
    `insert into abuse_reports (id, file_id, reason, reporter_ip_hash) values (?, ?, ?, ?)`,
  ).bind(reportId, id, reason, ipHashValue).run();

  try {
    c.env.ANALYTICS.writeDataPoint({
      blobs: ['report', id, reason.slice(0, 100)],
      doubles: [1],
      indexes: [ipHashValue],
    });
  } catch {}

  return c.json({ ok: true, report_id: reportId });
}
