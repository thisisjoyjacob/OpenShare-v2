import type { Context } from 'hono';
import type { Bindings } from '../index';
import { looksLikeId } from '../lib/id';
import { signUnlockToken, verifyUnlockToken } from '../lib/crypto';
import { parseCookie } from '../lib/cookies';

type Ctx = Context<{ Bindings: Bindings }>;

const ADMIN_SESSION_COOKIE = 'fs_admin';
const ADMIN_SESSION_TTL_SECONDS = 86400; // 24 hours

export async function isAdminAuthed(c: Ctx): Promise<boolean> {
  if (c.req.header('Authorization') === `Bearer ${c.env.ADMIN_TOKEN}`) return true;
  const token = parseCookie(c.req.header('Cookie') ?? null, ADMIN_SESSION_COOKIE);
  if (!token) return false;
  return await verifyUnlockToken(c.env.ADMIN_TOKEN, 'admin', token);
}

export function requireAdmin(c: Ctx, next: () => Promise<void> | void) {
  return isAdminAuthed(c).then((ok) => {
    if (!ok) return c.text('unauthorized\n', 401);
    return next();
  });
}

export async function handleAdminLogin(c: Ctx): Promise<Response> {
  let token = c.req.header('X-Admin-Token') ?? '';
  if (!token) {
    const ct = c.req.header('content-type') ?? '';
    if (ct.includes('application/x-www-form-urlencoded') || ct.includes('multipart/form-data')) {
      const body = await c.req.parseBody();
      token = String(body.token ?? '');
    } else if (ct.includes('application/json')) {
      try {
        const body = await c.req.json<{ token?: string }>();
        token = String(body.token ?? '');
      } catch {}
    }
  }
  // Timing-safe compare against the real admin token
  const expected = c.env.ADMIN_TOKEN;
  let diff = token.length ^ expected.length;
  for (let i = 0; i < Math.min(token.length, expected.length); i++) {
    diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  if (diff !== 0) return c.html(renderLogin('incorrect token'), 401);

  const session = await signUnlockToken(c.env.ADMIN_TOKEN, 'admin', ADMIN_SESSION_TTL_SECONDS);
  const isHttps = c.req.url.startsWith('https:');
  const secure = isHttps ? '; Secure' : '';
  return new Response(null, {
    status: 303,
    headers: {
      Location: '/admin',
      'Set-Cookie': `${ADMIN_SESSION_COOKIE}=${session.value}; Path=/admin; Max-Age=${session.maxAge}; HttpOnly; SameSite=Strict${secure}`,
    },
  });
}

export async function handleAdminLogout(c: Ctx): Promise<Response> {
  const isHttps = c.req.url.startsWith('https:');
  const secure = isHttps ? '; Secure' : '';
  return new Response(null, {
    status: 303,
    headers: {
      Location: '/admin',
      'Set-Cookie': `${ADMIN_SESSION_COOKIE}=; Path=/admin; Max-Age=0; HttpOnly; SameSite=Strict${secure}`,
    },
  });
}

type StatsRow = {
  total_files: number;
  active_files: number;
  bytes_stored: number;
  total_uploads_24h: number;
  total_downloads: number;
  open_reports: number;
};

type RecentFile = {
  id: string;
  original_name: string;
  size_bytes: number;
  created_at: number;
  expires_at: number;
  downloads_used: number;
  max_downloads: number;
  uploader_ua_class: string | null;
  has_password: number;
};

type ReportRow = {
  id: string;
  file_id: string;
  reason: string;
  created_at: number;
};

async function loadStats(env: Bindings): Promise<StatsRow> {
  const dayAgo = Math.floor(Date.now() / 1000) - 86400;
  const row = await env.DB.prepare(
    `select
       (select count(*) from files) as total_files,
       (select count(*) from files where deleted_at is null and expires_at > unixepoch()) as active_files,
       (select coalesce(sum(size_bytes), 0) from files where deleted_at is null and expires_at > unixepoch()) as bytes_stored,
       (select count(*) from files where created_at >= ?1) as total_uploads_24h,
       (select coalesce(sum(downloads_used), 0) from files) as total_downloads,
       (select count(*) from abuse_reports where resolved_at is null) as open_reports`,
  ).bind(dayAgo).first<StatsRow>();
  return row ?? {
    total_files: 0, active_files: 0, bytes_stored: 0,
    total_uploads_24h: 0, total_downloads: 0, open_reports: 0,
  };
}

async function loadRecentFiles(env: Bindings, limit = 50): Promise<RecentFile[]> {
  const r = await env.DB.prepare(
    `select id, original_name, size_bytes, created_at, expires_at,
            downloads_used, max_downloads, uploader_ua_class,
            case when password_hash is null then 0 else 1 end as has_password
       from files
      where deleted_at is null
      order by created_at desc
      limit ?1`,
  ).bind(limit).all<RecentFile>();
  return r.results ?? [];
}

async function loadOpenReports(env: Bindings): Promise<ReportRow[]> {
  const r = await env.DB.prepare(
    `select id, file_id, reason, created_at
       from abuse_reports
      where resolved_at is null
      order by created_at desc
      limit 100`,
  ).all<ReportRow>();
  return r.results ?? [];
}

export async function handleAdminStats(c: Ctx): Promise<Response> {
  return c.json(await loadStats(c.env));
}

export async function handleAdminFiles(c: Ctx): Promise<Response> {
  return c.json(await loadRecentFiles(c.env));
}

export async function handleAdminForceDelete(c: Ctx): Promise<Response> {
  const id = c.req.param('id');
  if (!looksLikeId(id)) return c.text('not found\n', 404);

  const row = await c.env.DB.prepare(
    `select storage_key from files where id = ?1 and deleted_at is null`,
  ).bind(id).first<{ storage_key: string }>();
  if (!row) return c.text('not found\n', 404);

  await c.env.DB.prepare(
    `update files set deleted_at = unixepoch() where id = ?1`,
  ).bind(id).run();

  c.executionCtx.waitUntil(
    c.env.BUCKET.delete(row.storage_key).catch((e) => console.error('admin delete R2 fail', e)),
  );
  return c.text('deleted\n');
}

export async function handleAdminResolveReport(c: Ctx): Promise<Response> {
  const id = c.req.param('reportId');
  if (!id) return c.text('report id required\n', 400);
  await c.env.DB.prepare(
    `update abuse_reports set resolved_at = unixepoch() where id = ?1`,
  ).bind(id).run();
  return c.text('resolved\n');
}

export async function handleAdminDashboard(c: Ctx): Promise<Response> {
  if (!(await isAdminAuthed(c))) {
    return c.html(renderLogin());
  }
  const [stats, files, reports] = await Promise.all([
    loadStats(c.env),
    loadRecentFiles(c.env, 25),
    loadOpenReports(c.env),
  ]);
  return c.html(renderDashboard(stats, files, reports));
}

function renderLogin(error?: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>freeshare admin · login</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{margin:0;font:15px/1.55 -apple-system,system-ui,sans-serif;color:#1a1a1a;background:#f7f7f8;display:grid;place-items:center;min-height:100vh}
form{background:#fff;padding:28px 32px;border-radius:10px;border:1px solid #e5e7eb;max-width:360px;width:90%}
h1{margin:0 0 16px;font-size:18px}
input{width:100%;padding:10px 12px;border:1px solid #e5e7eb;border-radius:6px;font:13px ui-monospace,SF Mono,monospace;margin-bottom:12px;box-sizing:border-box}
button{width:100%;padding:11px;background:#0066cc;color:#fff;border:none;border-radius:6px;font-size:15px;cursor:pointer}
button:hover{background:#0052a3}
.err{color:#c81e1e;font-size:13px;margin-bottom:12px}
</style></head><body>
<form method="POST" action="/admin/login">
  <h1>admin login</h1>
  ${error ? `<div class="err">${error}</div>` : ''}
  <input type="password" name="token" placeholder="admin token" autocomplete="off" autofocus required>
  <button type="submit">sign in</button>
</form></body></html>`;
}

// ---- Dashboard HTML ----

function renderDashboard(stats: StatsRow, files: RecentFile[], reports: ReportRow[]): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>freeshare admin</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
*{box-sizing:border-box}
body{margin:0;font:14px/1.5 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;color:#1a1a1a;background:#f7f7f8;padding:24px}
main{max-width:1100px;margin:0 auto}
h1{margin:0 0 24px;font-size:22px}
h2{font-size:15px;text-transform:uppercase;color:#6b7280;letter-spacing:.5px;margin:32px 0 12px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
.stat{background:#fff;padding:16px 18px;border-radius:8px;border:1px solid #e5e7eb}
.stat .label{color:#6b7280;font-size:12px;text-transform:uppercase;letter-spacing:.5px}
.stat .value{font-size:22px;font-weight:600;margin-top:4px}
table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;border:1px solid #e5e7eb;font-size:13px}
th,td{padding:10px 12px;text-align:left;border-bottom:1px solid #e5e7eb}
th{background:#f7f7f8;font-weight:600;color:#6b7280;font-size:12px;text-transform:uppercase;letter-spacing:.5px}
tr:last-child td{border-bottom:none}
td.id{font-family:ui-monospace,SF Mono,monospace}
td.name{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button{padding:5px 10px;border:1px solid #e5e7eb;background:#fff;border-radius:4px;cursor:pointer;font-size:12px}
button:hover{background:#f7f7f8}
button.danger{color:#c81e1e;border-color:#fecaca}
button.danger:hover{background:#fef2f2}
.empty{padding:24px;color:#6b7280;text-align:center;background:#fff;border-radius:8px;border:1px solid #e5e7eb}
.tag{display:inline-block;padding:1px 6px;border-radius:3px;background:#eef2ff;color:#4338ca;font-size:11px;margin-left:4px}
</style></head><body><main>
<h1>freeshare admin</h1>

<div class="stats">
  <div class="stat"><div class="label">active files</div><div class="value">${stats.active_files}</div></div>
  <div class="stat"><div class="label">total files (all-time)</div><div class="value">${stats.total_files}</div></div>
  <div class="stat"><div class="label">storage used</div><div class="value">${formatBytes(stats.bytes_stored)}</div></div>
  <div class="stat"><div class="label">uploads (24h)</div><div class="value">${stats.total_uploads_24h}</div></div>
  <div class="stat"><div class="label">total downloads</div><div class="value">${stats.total_downloads}</div></div>
  <div class="stat"><div class="label">open reports</div><div class="value" style="color:${stats.open_reports > 0 ? '#c81e1e' : 'inherit'}">${stats.open_reports}</div></div>
</div>

${reports.length > 0 ? `
<h2>open abuse reports</h2>
<table>
  <thead><tr><th>file</th><th>reason</th><th>received</th><th></th></tr></thead>
  <tbody>
    ${reports.map((r) => `<tr>
      <td class="id"><a href="/${r.file_id}" target="_blank">${r.file_id}</a></td>
      <td>${escapeHtml(r.reason).slice(0, 200)}</td>
      <td>${new Date(r.created_at * 1000).toISOString().slice(0, 16).replace('T', ' ')}</td>
      <td>
        <button class="danger" onclick="adminAction('DELETE','/admin/files/${r.file_id}')">delete file</button>
        <button onclick="adminAction('POST','/admin/reports/${r.id}/resolve')">resolve</button>
      </td>
    </tr>`).join('')}
  </tbody>
</table>
` : ''}

<h2>recent files</h2>
${files.length === 0 ? '<div class="empty">no files yet</div>' : `<table>
  <thead><tr><th>id</th><th>name</th><th>size</th><th>uploaded</th><th>expires</th><th>downloads</th><th>via</th><th></th></tr></thead>
  <tbody>
    ${files.map((f) => `<tr>
      <td class="id"><a href="/${f.id}" target="_blank">${f.id}</a></td>
      <td class="name" title="${escapeHtml(f.original_name)}">${escapeHtml(f.original_name)}${f.has_password ? '<span class="tag">pw</span>' : ''}</td>
      <td>${formatBytes(f.size_bytes)}</td>
      <td>${ago(f.created_at)}</td>
      <td>${ago(f.expires_at, true)}</td>
      <td>${f.downloads_used}/${f.max_downloads === 0 ? '∞' : f.max_downloads}</td>
      <td>${f.uploader_ua_class ?? ''}</td>
      <td><button class="danger" onclick="adminAction('DELETE','/admin/files/${f.id}')">delete</button></td>
    </tr>`).join('')}
  </tbody>
</table>`}

<p style="margin-top:24px;text-align:right"><a href="/admin/logout" style="color:#6b7280;font-size:13px">sign out</a></p>
<script>
async function adminAction(method, url){
  if(!confirm(method + ' ' + url + ' ?')) return;
  // Cookie auth — no need to add Authorization header
  var r = await fetch(url, { method: method, credentials: 'same-origin' });
  if(r.ok){ location.reload(); } else { alert('failed: ' + r.status); }
}
</script>
</main></body></html>`;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function ago(unixSeconds: number, future = false): string {
  const diff = future
    ? unixSeconds - Math.floor(Date.now() / 1000)
    : Math.floor(Date.now() / 1000) - unixSeconds;
  const abs = Math.abs(diff);
  let label: string;
  if (abs < 60) label = `${abs}s`;
  else if (abs < 3600) label = `${Math.floor(abs / 60)}m`;
  else if (abs < 86400) label = `${Math.floor(abs / 3600)}h`;
  else label = `${Math.floor(abs / 86400)}d`;
  return future ? `in ${label}` : `${label} ago`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!
  ));
}
