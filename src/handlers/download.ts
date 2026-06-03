import type { Context } from 'hono';
import type { Bindings } from '../index';
import { claimDownload, getFileMeta, markDeleted, type FileMeta } from '../lib/db';
import { isCurlClient } from '../lib/ua';
import { looksLikeId } from '../lib/id';
import { verifyUnlockToken } from '../lib/crypto';
import { parseCookie } from '../lib/cookies';

type Ctx = Context<{ Bindings: Bindings }>;

async function userHasUnlock(c: Ctx, id: string): Promise<boolean> {
  const token = parseCookie(c.req.header('Cookie') ?? null, `unlock_${id}`);
  if (!token) return false;
  return await verifyUnlockToken(c.env.ADMIN_TOKEN, id, token);
}

export async function handleLanding(c: Ctx): Promise<Response> {
  const id = c.req.param('id');
  if (!looksLikeId(id)) return c.text('not found\n', 404);

  const ua = c.req.header('user-agent') ?? null;
  const meta = await getFileMeta(c.env, id);

  if (!meta) {
    return isCurlClient(ua)
      ? c.text('not found or expired\n', 404)
      : c.html(renderNotFound(), 404);
  }

  if (isCurlClient(ua)) {
    return c.text(`${c.env.BASE_URL}/${id}/raw\n`);
  }
  if (meta.has_password && !(await userHasUnlock(c, id))) {
    return c.html(renderUnlockPrompt(id, meta), 401);
  }
  return c.html(renderLanding(c.env.BASE_URL, id, meta));
}

export async function handleDownload(c: Ctx): Promise<Response> {
  const id = c.req.param('id');
  if (!looksLikeId(id)) return c.text('not found\n', 404);

  // Phase 3: gate before claiming so a wrong password doesn't burn a credit
  const meta = await getFileMeta(c.env, id);
  if (!meta) return c.text('not found, expired, or already downloaded\n', 404);
  if (meta.has_password && !(await userHasUnlock(c, id))) {
    return c.text('password required\n', 401);
  }

  const claim = await claimDownload(c.env, id);
  if (!claim) {
    return c.text('not found, expired, or already downloaded\n', 404);
  }

  const obj = await c.env.BUCKET.get(claim.storage_key);
  if (!obj) {
    console.error('R2 missing for claimed id', id, claim.storage_key);
    return c.text('file unavailable\n', 410);
  }

  if (claim.max_downloads !== 0 && claim.downloads_used >= claim.max_downloads) {
    c.executionCtx.waitUntil(
      (async () => {
        try {
          await c.env.BUCKET.delete(claim.storage_key);
          await markDeleted(c.env, id);
        } catch (err) {
          console.error('post-download cleanup failed', err);
        }
      })(),
    );
  }

  // Analytics event
  try {
    c.env.ANALYTICS.writeDataPoint({
      blobs: ['download', id, isCurlClient(c.req.header('user-agent') ?? null) ? 'curl' : 'browser'],
      doubles: [claim.size_bytes],
      indexes: [id],
    });
  } catch {}

  const headers = new Headers();
  headers.set('Content-Type', claim.content_type ?? 'application/octet-stream');
  headers.set('Content-Length', String(claim.size_bytes));
  // RFC 6266: ASCII-safe quoted `filename` for legacy clients + RFC 5987
  // `filename*` for the real UTF-8 name. encodeURIComponent inside a quoted
  // filename mangles spaces (-> %20) on disk, so it must only be used in filename*.
  const asciiName = claim.original_name.replace(/["\\\x00-\x1f\x7f]/g, '_');
  headers.set(
    'Content-Disposition',
    `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(claim.original_name)}`,
  );
  headers.set('Cache-Control', 'no-store');
  return new Response(obj.body, { status: 200, headers });
}

// ---- HTML rendering ----

function renderNotFound(): string {
  return wrap('Not found', `
    <h1>not found</h1>
    <p>This file does not exist, has expired, or has already been downloaded.</p>
    <p><a class="btn" href="/">upload a new file</a></p>
  `);
}

function renderUnlockPrompt(id: string, meta: FileMeta): string {
  return wrap(`${meta.original_name} · locked`, `
    <h1>password required</h1>
    <p class="cli">${escapeHtml(meta.original_name)} · ${formatBytes(meta.size_bytes)}</p>
    <form method="POST" action="/${id}/unlock">
      <input type="password" name="password" placeholder="enter password" autofocus required>
      <button type="submit" class="btn">unlock</button>
    </form>
  `);
}

function renderLanding(baseUrl: string, id: string, meta: FileMeta): string {
  const sizeFmt = formatBytes(meta.size_bytes);
  const expires = new Date(meta.expires_at * 1000).toUTCString();
  const remaining = meta.max_downloads === 0
    ? 'unlimited'
    : `${meta.max_downloads - meta.downloads_used} of ${meta.max_downloads}`;
  const dl = `${baseUrl}/${id}/raw`;
  return wrap(`${meta.original_name} · freeshare`, `
    <h1>${escapeHtml(meta.original_name)}</h1>
    <dl class="meta">
      <dt>size</dt><dd>${sizeFmt}</dd>
      <dt>downloads remaining</dt><dd>${remaining}</dd>
      <dt>expires</dt><dd>${expires}</dd>
    </dl>
    <p><a class="btn" href="${dl}">download</a></p>
    <p class="cli">or in a terminal: <code>curl -O ${dl}</code></p>
    <footer><a href="/">freeshare.biz</a></footer>
  `);
}

function wrap(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>${baseCSS()}</style></head><body><main>${body}</main></body></html>`;
}

function baseCSS(): string {
  return `
:root{--ink:#1a1a1a;--mute:#6b7280;--bg:#fff;--accent:#0066cc;--accent-hover:#0052a3;--card:#f7f7f8;--border:#e5e7eb}
*{box-sizing:border-box}
body{margin:0;font:15px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:560px;margin:48px auto;padding:0 20px}
h1{font-size:24px;margin:0 0 16px;word-break:break-all}
dl.meta{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;color:var(--mute);font-size:14px;margin:16px 0 28px}
dl.meta dt{color:var(--mute)} dl.meta dd{margin:0;color:var(--ink)}
.btn{display:inline-block;background:var(--accent);color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:500;border:none;cursor:pointer;font-size:15px}
.btn:hover{background:var(--accent-hover)}
code{background:var(--card);padding:2px 6px;border-radius:4px;font:13px ui-monospace,SF Mono,Menlo,monospace}
.cli{color:var(--mute);font-size:13px}
footer{margin-top:48px;color:var(--mute);font-size:12px}
footer a{color:var(--mute)}
form{display:flex;gap:8px;margin:16px 0}
input[type="password"],input[type="text"]{flex:1;padding:10px 12px;border:1px solid var(--border);border-radius:6px;font-size:15px}
`;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!
  ));
}
