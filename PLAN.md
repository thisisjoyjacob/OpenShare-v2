# Openshare v2 — `freeshare.biz`

A Bashupload-style temporary file sharing service. Curl-friendly, web UI, public launch.

## Goals

- `curl https://freeshare.biz -T file.zip` returns a shareable URL (one-liner UX is sacred)
- Drag-drop web UI as the primary discovery surface
- Files auto-expire (default 3 days, max 14)
- One-shot download by default; password, custom expiry, multi-download as optional knobs
- Public service — must handle abuse, must comply with hosting/CSAM rules
- Run entirely on Cloudflare. Zero servers.

## Stack (locked)

| Concern | Choice |
|---|---|
| Compute | Cloudflare Workers (TypeScript) |
| Object storage | Cloudflare R2 |
| Metadata DB | Cloudflare D1 (SQLite at the edge) |
| Static site / web UI | Cloudflare Pages |
| Cron / cleanup | Cloudflare Cron Triggers |
| Analytics | Workers Analytics Engine + Web Analytics |
| DDoS / WAF / CDN / TLS | Cloudflare (free plan) |
| CSAM scanning | Cloudflare CSAM Scanning Tool |
| Captcha (web only) | Cloudflare Turnstile |
| Email (abuse@) | Cloudflare Email Routing → personal inbox |
| Domain / DNS | `freeshare.biz` on Cloudflare |
| Error tracking | Sentry (free tier) |
| Uptime | UptimeRobot |

---

## ⚠ Critical constraint: Workers request body size

Cloudflare Workers caps single-request body size well below 10GB. That breaks `curl -T 10GB.zip` against a Worker endpoint, which is the headline Bashupload feature.

**Pick one** (this gates Phase 1):

| Option | Curl one-liner works? | Max upload | Effort | Verdict |
|---|---|---|---|---|
| **A. Cap at ~500MB** | ✅ Yes | ~500MB | Lowest | Ships fastest. Covers 95% of real use. Loses "10GB" marketing. |
| **B. Presigned-URL flow** | ❌ No (needs 2 requests) | 10GB+ | Medium | Web UI works for 10GB; curl users get a 2-line script instead of `-T`. |
| **C. Custom `freeshare` CLI** | ❌ (different command) | 10GB+ | High (+3 d) | Ship a Go binary that does R2 multipart. Loses curl portability. |
| **D. Tiny VPS for upload edge** | ✅ Yes | 10GB | Medium | Re-adds ops. You explicitly said no VPS. Listed for completeness. |

**Default recommendation: Option A for launch, add Option B after v1 if demand exists.** A 500MB cap is honest and lets us ship in a week.

---

## Architecture

```
                ┌─────────────────────────────────────┐
   curl / web ─▶│  Cloudflare edge (free plan)         │
                │  ├─ WAF / DDoS / Rate Limiting       │
                │  ├─ Turnstile (web uploads only)     │
                │  ├─ Pages (static UI, legal pages)   │
                │  └─ Workers (API + admin)            │
                └──┬─────────────┬────────────────────┘
                   │             │
              D1 (metadata)   R2 (objects)
                   │
        Cron Trigger ─▶ cleanup Worker
                   │
        Analytics Engine (event firehose)
```

## Data model (D1)

```sql
create table files (
  id              text primary key,         -- base62(12), e.g. "9kP2mZx7q1Aa"
  storage_key     text not null,            -- R2 key
  original_name   text not null,
  size_bytes      integer not null,
  content_type    text,
  sha256          text,                     -- computed during stream
  password_hash   text,                     -- bcrypt, nullable
  max_downloads   integer not null default 1,
  downloads_used  integer not null default 0,
  expires_at      integer not null,         -- unix seconds
  owner_token     text not null,            -- 32-byte hex, returned on upload
  created_at      integer not null default (unixepoch()),
  deleted_at      integer,
  upload_ip_hash  text,                     -- sha256(ip + daily_salt)
  uploader_ua_class text                    -- 'curl' | 'browser' | 'other'
);
create index idx_files_expires on files(expires_at) where deleted_at is null;

create table abuse_reports (
  id               text primary key,
  file_id          text not null,
  reason           text not null,
  reporter_ip_hash text,
  created_at       integer not null default (unixepoch())
);
```

Analytics events go to Analytics Engine, **not** D1 (D1 is sized for metadata, not a firehose).

## API surface

| Method | Path | Purpose |
|---|---|---|
| `PUT /:filename` | **Unified upload** — curl and web both PUT raw body (streamed to R2). Web UI uses XHR for upload progress. |
| `GET /:id` | HTML landing page (browser) or plain text URL (curl) |
| `GET /:id/raw` | Download — atomic decrement |
| `POST /:id/unlock` | Submit password → short-TTL signed cookie |
| `DELETE /:id` | Owner delete (`X-Owner-Token`) |
| `POST /:id/report` | Abuse report (rate-limited) |
| `GET /admin` | Admin dashboard (Bearer token) |
| `GET /admin/stats` | Analytics JSON |
| `GET /admin/files` | File browser |
| `DELETE /admin/files/:id` | Admin force-delete |
| `GET /healthz` | UptimeRobot endpoint |

> **Note (Phase 1 decision):** consolidated to a single `PUT` endpoint instead of separate `POST /api/upload` multipart. Reason: Workers' 128MB per-invocation memory makes multipart parsing of 500MB files infeasible; raw-body PUT streams directly to R2 with no buffering. Web UI uses XHR-PUT for progress events.

Upload knobs (header or query, both accepted):
- `X-Expires: 24h` / `?expires=7d` — capped at 14d
- `X-Max-Downloads: 5` / `?downloads=5` — 0 = unlimited (admin gate)
- `X-Password: hunter2` / `?password=…` — stored as bcrypt hash only

## Critical implementation details

**Streaming upload to R2:**
```ts
const r2obj = await env.BUCKET.put(key, request.body, {
  httpMetadata: { contentType: request.headers.get('content-type') ?? 'application/octet-stream' },
  customMetadata: { originalName, ownerToken },
});
```
R2 binding accepts a `ReadableStream` — never buffers. Compute SHA-256 via a tee'd transform stream. Reject upfront if `Content-Length` exceeds the chosen cap (Option A: 500MB).

**Atomic one-shot download** (race-safe):
```sql
update files
set downloads_used = downloads_used + 1
where id = ?1
  and deleted_at is null
  and expires_at > unixepoch()
  and (max_downloads = 0 or downloads_used < max_downloads)
returning storage_key, content_type, original_name, password_hash;
```
Only stream from R2 if a row came back. If `downloads_used = max_downloads`, fire-and-forget an R2 delete after the response completes (`ctx.waitUntil`).

**Cleanup Worker** (Cron Trigger, every 5 min):
1. Select expired/exhausted files (limit 100/run)
2. Batch-delete from R2 via S3 API
3. Mark `deleted_at` in D1

**Admin auth:**
- `ADMIN_TOKEN` stored as Wrangler secret
- `/admin/*` middleware: `Authorization: Bearer <token>`
- No login form for v1. Bookmark with token in URL fragment if needed.

**Content negotiation:**
- `User-Agent: curl/*` → `text/plain` URL + trailing newline (scripts can `URL=$(curl …)`)
- Anything else → HTML landing page with download button, copy-curl-cmd, and delete URL

**Curl progress trick:** stream `Transfer-Encoding: chunked` response while upload is in progress, flushing dot-progress lines — same UX Bashupload has.

**Abuse / security:**
- Turnstile on web uploads only (curl can't solve a captcha)
- Cloudflare Rate Limiting rules (configured in dashboard, not code):
  - 20 uploads/hr per IP
  - 50GB/day per IP
  - 200 downloads/hr per IP
- Per-IP storage cap enforced in Worker (D1 lookup before accepting upload)
- Total bucket ceiling (e.g. 500GB) — refuse new uploads when exceeded
- CSAM Scanning Tool enabled on the zone
- ID space: 12 chars of base62 → 3.2 × 10²¹ possibilities, unenumerable

## Phased build

| Phase | Scope | Est |
|---|---|---|
| 0 | Domain on Cloudflare · R2 bucket · D1 DB · Wrangler project skeleton · Sentry | ½ d |
| 1 | Upload (curl + web) + download streaming + atomic decrement | 1 d |
| 2 | TTL + Cron cleanup + owner delete | ½ d |
| 3 | Password, custom expiry, max-downloads | ½ d |
| 4 | Web UI (drag-drop, progress, options, success page) on Pages | 1 d |
| 5 | Admin dashboard + Analytics Engine wiring + abuse reports | 1 d |
| 6 | Turnstile, rate limits, ToS/Privacy/DMCA pages, `abuse@` email | 1 d |
| 7 | CSAM scanning enable, UptimeRobot, README, screenshots | ½ d |
| 8 | Public launch: Show HN, public GitHub repo, social posts | ½ d |
| | **Total** | **~6 working days** |

## Cost projection (monthly, light traffic)

| Item | Cost |
|---|---|
| Workers Paid plan | $5 |
| R2 storage @ 200GB avg | ~$3 |
| R2 Class A ops (writes) | ~$1 |
| R2 Class B ops (reads) | ~$1 |
| R2 egress | **$0** |
| D1 | $0 (free tier covers metadata) |
| Pages, Turnstile, Email Routing, Analytics, Web Analytics | $0 |
| Domain (.biz) | ~$1.25/mo amortized |
| Sentry, UptimeRobot | $0 (free tiers) |
| **Total** | **~$11/mo** |

Scales linearly with stored GB. Egress free is the whole reason this works.

## Open decisions (answer before Phase 1)

1. **Upload size strategy** — A / B / C / D (recommend A, ship in week, add B later)
2. **Default expiry** — 3 days like Bashupload, or shorter?
3. **Default max-downloads** — 1 (one-shot) or 5?
4. **Rate-limit defaults** — confirm 20 uploads/hr, 50GB/day, 200 downloads/hr per IP
5. **Public GitHub repo from day one, or after launch?**
6. **Branding** — logo / favicon / OG image — DIY or hire a designer pre-launch?

## Operations / abuse / legal (non-optional for public launch)

- `/legal/terms`, `/legal/privacy`, `/legal/dmca` static pages on Cloudflare Pages
- `abuse@freeshare.biz` routed to personal inbox via Cloudflare Email Routing
- CSAM Scanning Tool enabled on zone
- Daily D1 → R2 backup (Cron Trigger)
- Sentry on all Worker errors
- UptimeRobot pinging `/healthz` every 5 min

## Out of scope (v1)

- User accounts / login
- File previews (inline PDF / video / image)
- Folders / multi-file uploads
- Public API tokens for programmatic use
- Client-side E2E encryption
- Internationalization
