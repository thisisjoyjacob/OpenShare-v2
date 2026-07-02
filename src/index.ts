import { Hono } from 'hono';
import { handleUpload } from './handlers/upload';
import { handleLanding, handleDownload } from './handlers/download';
import { handleOwnerDelete } from './handlers/delete';
import { handleUnlock } from './handlers/unlock';
import { handleReport } from './handlers/report';
import {
  handleAdminDashboard,
  handleAdminStats,
  handleAdminFiles,
  handleAdminForceDelete,
  handleAdminResolveReport,
  handleAdminLogin,
  handleAdminLogout,
  requireAdmin,
} from './handlers/admin';
import { runCleanup } from './cron/cleanup';
import { runBackup } from './cron/backup';
import { renderHomePage } from './web/home';
import { renderTerms, renderPrivacy, renderDmca } from './web/legal';
import { ROBOTS_TXT, FAVICON_SVG, QRCODE_JS } from './web/static';

export type Bindings = {
  BUCKET: R2Bucket;
  DB: D1Database;
  ANALYTICS: AnalyticsEngineDataset;
  ADMIN_TOKEN: string;
  IP_HASH_SALT: string;
  BASE_URL: string;
  MAX_UPLOAD_BYTES: string;
  DEFAULT_EXPIRY_SECONDS: string;
  MAX_EXPIRY_SECONDS: string;
  DEFAULT_MAX_DOWNLOADS: string;
  STORAGE_CEILING_BYTES: string;
  PER_IP_STORAGE_CAP_BYTES: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
};

const app = new Hono<{ Bindings: Bindings }>();

// Static endpoints
app.get('/robots.txt', (c) => c.text(ROBOTS_TXT, 200, { 'Cache-Control': 'public, max-age=86400' }));
app.get('/favicon.svg', (c) => new Response(FAVICON_SVG, {
  headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' },
}));
app.get('/favicon.ico', (c) => new Response(FAVICON_SVG, {
  headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' },
}));
app.get('/qr.js', (c) => new Response(QRCODE_JS, {
  headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=604800, immutable' },
}));

app.get('/healthz', async (c) => {
  try {
    await c.env.DB.prepare('select 1').first();
  } catch {
    return c.text('db unreachable', 503);
  }
  return c.text('ok');
});

// Root: web UI for browsers, plain-text usage for curl.
app.get('/', (c) => {
  const ua = c.req.header('user-agent') ?? '';
  if (ua.toLowerCase().startsWith('curl/')) {
    return c.text(
      `freeshare.biz — temporary file sharing\n` +
      `usage: curl ${c.env.BASE_URL} -T your_file.txt\n`,
      200,
      { 'Content-Type': 'text/plain; charset=utf-8' },
    );
  }
  return c.html(renderHomePage(c.env.BASE_URL, c.env.TURNSTILE_SITE_KEY, parseInt(c.env.MAX_UPLOAD_BYTES, 10)));
});

// ---- Legal pages ----
app.get('/legal/terms', (c) => c.html(renderTerms()));
app.get('/legal/privacy', (c) => c.html(renderPrivacy()));
app.get('/legal/dmca', (c) => c.html(renderDmca()));

// ---- Admin (must come before /:id catch-all to avoid being shadowed) ----
app.post('/admin/login', handleAdminLogin);
app.get('/admin/logout', handleAdminLogout);
app.get('/admin/stats', requireAdmin, handleAdminStats);
app.get('/admin/files', requireAdmin, handleAdminFiles);
app.delete('/admin/files/:id', requireAdmin, handleAdminForceDelete);
app.post('/admin/reports/:reportId/resolve', requireAdmin, handleAdminResolveReport);
app.get('/admin', handleAdminDashboard);

// ---- Upload (curl + web both hit this) ----
app.put('/:filename', handleUpload);

// ---- Download / landing / per-file actions ----
app.get('/:id/raw', handleDownload);
app.post('/:id/unlock', handleUnlock);
app.delete('/:id', handleOwnerDelete);
app.post('/:id/report', handleReport);
app.get('/:id', handleLanding);

export default {
  fetch: app.fetch,
  scheduled: async (event: ScheduledController, env: Bindings, ctx: ExecutionContext) => {
    console.log('cron tick', event.cron);
    // Daily backup runs once at 03:00 UTC; cleanup runs every 5 min.
    if (event.cron === '0 3 * * *') {
      ctx.waitUntil(runBackup(env).catch((err) => console.error('backup failed', err)));
    } else {
      ctx.waitUntil(runCleanup(env).catch((err) => console.error('cleanup failed', err)));
    }
  },
} satisfies ExportedHandler<Bindings>;
