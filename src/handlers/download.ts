import type { Context } from 'hono';
import type { Bindings } from '../index';
import { claimDownload, getFileMeta, markDeleted, type FileMeta } from '../lib/db';
import { isCurlClient } from '../lib/ua';
import { looksLikeId } from '../lib/id';
import { verifyUnlockToken } from '../lib/crypto';
import { parseCookie } from '../lib/cookies';
import { THEME_CSS, FONT_LINKS } from '../web/theme';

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
    <h1>not found<span class="cur">▋</span></h1>
    <p>This file does not exist, has expired, or has already been downloaded.</p>
    <p><a class="btn" href="/">upload a new file</a></p>
  `);
}

function renderUnlockPrompt(id: string, meta: FileMeta): string {
  return wrap(`${meta.original_name} · locked`, `
    <h1>password required</h1>
    <p class="cli">${escapeHtml(meta.original_name)} · ${formatBytes(meta.size_bytes)}</p>
    <p style="margin:12px 0"><span class="expire-pill">password-protected</span></p>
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
  const oneShot = meta.max_downloads === 1;
  const dl = `${baseUrl}/${id}/raw`;
  const pageUrl = `${baseUrl}/${id}`;
  return wrap(`${meta.original_name} · freeshare`, `
    <h1>${escapeHtml(meta.original_name)}</h1>
    ${oneShot ? '<p style="margin:0 0 16px"><span class="expire-pill">one-shot · downloads once, then gone</span></p>' : ''}
    <dl class="meta">
      <dt>size</dt><dd>${sizeFmt}</dd>
      <dt>downloads left</dt><dd>${remaining}</dd>
      <dt>expires</dt><dd class="accent">${expires}</dd>
    </dl>
    <p><a class="btn" href="${dl}">download</a></p>
    <p class="cli">or in a terminal: <code>curl -O ${dl}</code></p>
    <div class="qr-wrap" id="qrWrap"></div>
    <p class="qr-hint">scan to open this page on another device</p>
    <footer><a href="/">freeshare.biz</a></footer>
  `, `<script src="/qr.js"></script>
<script>
(function(){
  var el = document.getElementById('qrWrap');
  if(!el || typeof qrcode !== 'function') return;
  var qr = qrcode(0, 'M');
  qr.addData(${JSON.stringify(pageUrl)});
  qr.make();
  el.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0 });
})();
</script>`);
}

function wrap(title: string, body: string, extraBodyScript: string = ''): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
${FONT_LINKS}
<style>${baseCSS()}</style></head><body><main>${body}</main>${extraBodyScript}</body></html>`;
}

// Page-specific layout on top of the shared theme. See DESIGN.md.
function baseCSS(): string {
  return `${THEME_CSS}
main{max-width:560px;margin:56px auto;padding:0 20px}
h1{font-family:var(--mono);font-weight:800;font-size:24px;letter-spacing:-1px;margin:0 0 16px;word-break:break-all}
dl.meta{display:grid;grid-template-columns:max-content 1fr;gap:8px 18px;font-family:var(--mono);font-size:14px;margin:16px 0 28px;font-variant-numeric:tabular-nums}
dl.meta dt{color:var(--muted);text-transform:uppercase;font-size:11px;letter-spacing:1px;align-self:center}
dl.meta dd{margin:0;color:var(--ink)}
dl.meta dd.accent{color:var(--accent-text)}
.btn{padding:11px 22px;font-size:15px}
.cli{color:var(--muted);font-family:var(--mono);font-size:13px}
form{display:flex;gap:8px;margin:18px 0}
form input{flex:1}
.qr-wrap{display:inline-block;background:#fff;padding:10px;border-radius:var(--radius);border:1px solid var(--border);line-height:0;margin-top:20px}
.qr-wrap svg{display:block;width:132px;height:132px}
.qr-hint{margin-top:8px;color:var(--muted);font-size:12px;font-family:var(--mono)}`;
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
