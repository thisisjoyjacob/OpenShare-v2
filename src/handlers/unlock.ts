import type { Context } from 'hono';
import type { Bindings } from '../index';
import { looksLikeId } from '../lib/id';
import { verifyPassword, signUnlockToken } from '../lib/crypto';

type Ctx = Context<{ Bindings: Bindings }>;

async function extractPassword(c: Ctx): Promise<string> {
  const headerPwd = c.req.header('X-Password');
  if (headerPwd) return headerPwd;
  const ct = c.req.header('content-type') ?? '';
  if (ct.includes('application/json')) {
    try {
      const body = await c.req.json<{ password?: string }>();
      return String(body.password ?? '');
    } catch {
      return '';
    }
  }
  if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
    const body = await c.req.parseBody();
    return String(body.password ?? '');
  }
  return '';
}

export async function handleUnlock(c: Ctx): Promise<Response> {
  const id = c.req.param('id');
  if (!looksLikeId(id)) return c.text('not found\n', 404);

  const password = await extractPassword(c);
  if (!password) return c.text('password required\n', 400);

  const row = await c.env.DB.prepare(
    `select password_hash from files
      where id = ?1 and deleted_at is null and expires_at > unixepoch()`,
  ).bind(id).first<{ password_hash: string | null }>();

  if (!row) return c.text('not found or expired\n', 404);
  if (!row.password_hash) return c.text('no password set on this file\n', 400);

  if (!(await verifyPassword(password, row.password_hash))) {
    return c.text('incorrect password\n', 401);
  }

  const token = await signUnlockToken(c.env.ADMIN_TOKEN, id);
  const cookieName = `unlock_${id}`;
  const isHttps = c.req.url.startsWith('https:');
  const cookie = `${cookieName}=${token.value}; Path=/; Max-Age=${token.maxAge}; HttpOnly; SameSite=Strict${isHttps ? '; Secure' : ''}`;

  // For browser unlocks initiated from a form, redirect to /:id/raw to download.
  // For programmatic clients (Accept: application/json), return JSON.
  const wantsJson = (c.req.header('accept') ?? '').includes('application/json');
  if (wantsJson) {
    return new Response(JSON.stringify({ ok: true, expires_in: token.maxAge }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Set-Cookie': cookie },
    });
  }
  return new Response(null, {
    status: 303,
    headers: { Location: `/${id}/raw`, 'Set-Cookie': cookie },
  });
}
