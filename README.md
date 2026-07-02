# freeshare.biz

Temporary file sharing on the Cloudflare edge. Curl-friendly. Zero servers.

```
$ curl https://freeshare.biz -T report.pdf
https://freeshare.biz/aB3kZ9pXq2Lm
```

- **95 MB** per file (Cloudflare zone plan limit), default expiry **1 day** (max 14d)
- **One-shot download** by default; configurable up to 1000
- **Password protection**, **custom expiry**, **owner delete** — all optional
- **Public** at `freeshare.biz`. No accounts.

Built on Cloudflare Workers + R2 + D1 + Cron Triggers + Analytics Engine + Turnstile. See `PLAN.md` for the full architecture and decision log.

---

## Repo layout

```
src/
├── index.ts            Hono router + scheduled handler
├── handlers/           HTTP route handlers (upload, download, unlock, delete, admin, report)
├── cron/cleanup.ts     Expired-file sweeper
├── lib/                id, ua, ip, db, crypto, knobs, turnstile, cookies
└── web/                home.ts + legal.ts (inlined HTML)
migrations/0001_init.sql
wrangler.toml
PLAN.md                 architecture, phases, open decisions
```

---

## Local development

```bash
npm install
cp .dev.vars.example .dev.vars   # fill in ADMIN_TOKEN, IP_HASH_SALT
npm run db:migrate:local
npm run dev                       # → http://localhost:8787
npm run typecheck                 # tsc --noEmit
```

`wrangler dev` uses local emulated R2 + D1, so you can develop offline.

---

## Production deployment — Cloudflare setup checklist

> **Everything below is a one-time setup.** After this, deploys are `npm run deploy`.

### 1. Cloudflare account + Wrangler CLI

```bash
npm install -g wrangler
wrangler login
```

### 2. Register the domain

In **Cloudflare dashboard → Registrar**, register or transfer `freeshare.biz` to Cloudflare. (Domain must be on Cloudflare for routes + Workers + Email Routing to work.)

### 3. Create R2 bucket

```bash
wrangler r2 bucket create freeshare-files
```

The binding in `wrangler.toml` already points to this bucket.

### 4. Create D1 database

```bash
npm run db:create
# Wrangler prints: database_id = "xxxxxxxx-xxxx-..."
# Copy that ID into wrangler.toml → [[d1_databases]].database_id
npm run db:migrate:remote
```

### 5. Configure secrets

Generate two long random hex strings:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Set them as Worker secrets:

```bash
wrangler secret put ADMIN_TOKEN        # paste one hex string
wrangler secret put IP_HASH_SALT       # paste the other
```

### 6. Configure custom domain route

In **Cloudflare dashboard → Workers & Pages → freeshare → Settings → Triggers**, add a custom domain route:

- Pattern: `freeshare.biz/*`
- Zone: `freeshare.biz`

Also add `www.freeshare.biz/*` if you want www redirects.

### 7. Deploy

```bash
npm run deploy
```

Once it's up, visit `https://freeshare.biz` and `https://freeshare.biz/admin`.

### 8. Enable Turnstile (CAPTCHA for web uploads)

1. In **Cloudflare dashboard → Turnstile → Add Site**, create a widget for `freeshare.biz`. Mode: managed.
2. Copy the **Site Key** and **Secret Key**.
3. Add to Worker:
   ```bash
   wrangler secret put TURNSTILE_SECRET_KEY      # paste secret key
   ```
4. Add to `wrangler.toml` under `[vars]`:
   ```toml
   TURNSTILE_SITE_KEY = "0x4AAAAA..."  # public, ok in source
   ```
5. Redeploy: `npm run deploy`

Curl uploads bypass Turnstile. Browser uploads will see the captcha widget on the home page.

### 9. Enable CSAM Scanning

In **Cloudflare dashboard → freeshare.biz → Security → CSAM Scanning Tool → Enable**.

This scans every served object against NCMEC + IWF hash lists. Free. **Required before public launch.**

### 10. Configure Email Routing for `abuse@`

In **Cloudflare dashboard → freeshare.biz → Email → Email Routing**:

1. Enable email routing (adds MX records automatically).
2. Add route: `abuse@freeshare.biz` → your personal inbox.
3. Verify your destination address via the confirmation email.

The legal pages already point at this address.

### 11. Configure rate limiting

In **Cloudflare dashboard → freeshare.biz → Security → WAF → Rate limiting rules**, add three rules:

| Rule name | Match | Action | Period | Threshold |
|---|---|---|---|---|
| upload limit | `Request method = PUT` | Block | 1h | 20 |
| upload bandwidth | `Request method = PUT` | Block | 24h | (bytes uploaded → 50 GB) — use bandwidth rule |
| download limit | `URI Path matches /^/[A-Za-z0-9]{12}/raw$/` | Block | 1h | 200 |

(Free plan has limited rate-limiting capacity — start with the simple per-IP rules and tune from real traffic.)

### 12. Configure monitoring

**UptimeRobot** (free):
- Add HTTP monitor: `https://freeshare.biz/healthz`, every 5 min.
- Alert to your email.

**Sentry** (optional, free tier):
- Create a project at sentry.io for Cloudflare Workers.
- Install `@sentry/cloudflare` and wrap the Worker handler (see Sentry CF docs).
- Add DSN as Worker secret: `wrangler secret put SENTRY_DSN`.

### 13. Cron Trigger

Already configured in `wrangler.toml` (`crons = ["*/5 * * * *"]`). The cleanup worker runs every 5 minutes — no setup needed beyond deploy.

---

## Operations

| What | Where |
|---|---|
| Live logs | `npm run tail` |
| Admin dashboard | `https://freeshare.biz/admin` — log in with the `ADMIN_TOKEN` value |
| R2 bucket usage | Cloudflare dashboard → R2 → freeshare-files → Metrics |
| Analytics Engine | Cloudflare dashboard → Workers → freeshare → Analytics Engine |
| Cron run history | Cloudflare dashboard → Workers → freeshare → Triggers → Cron |
| D1 query | `wrangler d1 execute freeshare --remote --command "select count(*) from files"` |

## API summary

```
PUT /:filename                       upload (curl + web), max 95MB
GET /:id                             landing (HTML for browser, plain text for curl)
GET /:id/raw                         download (atomic decrement)
POST /:id/unlock                     submit password → sets cookie
DELETE /:id                          owner-delete (header: X-Owner-Token)
POST /:id/report                     abuse report

GET /admin                           dashboard (cookie session)
POST /admin/login                    set session cookie
GET /admin/logout                    clear session
GET /admin/stats                     JSON aggregates
GET /admin/files                     recent files JSON
DELETE /admin/files/:id              admin force-delete
POST /admin/reports/:id/resolve      close a report

GET /healthz                         { ok }
GET /legal/{terms,privacy,dmca}
GET /qr.js                           vendored client-side QR encoder (see below)
```

### QR code

Both the upload success screen and the file landing page render a QR code
(client-side, via `/qr.js`) that encodes the **landing page URL** — never the
raw `/raw` download URL. Scanning opens the same page a browser would; the
scanner still has to tap "download" to actually claim the file. This keeps
one-shot credits from being burned by link-preview bots or automated
scanners that fetch a URL before a human sees it.

### Upload knobs (header or query string)

| Knob | Header | Query | Example |
|---|---|---|---|
| Custom expiry | `X-Expires` | `?expires=` | `24h`, `7d`, `3600` |
| Max downloads | `X-Max-Downloads` | `?downloads=` | `5`, `0` (admin only) |
| Password | `X-Password` | `?password=` | any string |

Example with all knobs:

```bash
curl -H "X-Expires: 7d" \
     -H "X-Max-Downloads: 10" \
     -H "X-Password: hunter2" \
     -T file.zip \
     https://freeshare.biz
```

## License

MIT (see LICENSE).
