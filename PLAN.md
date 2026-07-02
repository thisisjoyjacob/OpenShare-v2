<!-- /autoplan restore point: /c/Users/Lenovo1/.gstack/projects/OpenShare-v2/master-autoplan-restore-20260603-130337.md -->
# Openshare v2 — `freeshare.biz`

A Bashupload-style temporary file sharing service. Curl-friendly, web UI, public launch.

## Goals

- `curl https://freeshare.biz -T file.zip` returns a shareable URL (one-liner UX is sacred)
- Drag-drop web UI as the primary discovery surface
- Files auto-expire (default 1 day, max 14)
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

> **Update (2026-07-02):** Option A's 500MB assumed a Workers request-body limit, but production testing showed the real ceiling is Cloudflare's per-zone **"Maximum Upload Size"**, enforced at the edge *before* the Worker runs — 100MB on Free/Pro, configurable higher only on Business+. A 150MB upload against the live Free-plan zone returned a raw Cloudflare 413, confirming this. `MAX_UPLOAD_BYTES` was lowered to 95MB (`wrangler.toml`) to match reality and avoid users hitting an unstyled Cloudflare error page. Revisit only if the zone is upgraded to Business+.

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

---

<!-- AUTONOMOUS DECISION LOG -->
# /autoplan Review — freeshare.biz

> Retrospective review: PLAN.md was already implemented (commits `b72c82f`, `6d8e139`).
> Every finding below is grounded in the shipped code, with `file:line` citations.
> Premises confirmed by operator: **all 4 accepted as-is** (P-C one-shot semantics and
> P-D WAF-only rate limiting are documented as Known Limitations, not defects).

## Decision Audit Trail

| # | Phase | Decision | Principle | Rationale | Rejected alt |
|---|-------|----------|-----------|-----------|--------------|
| 1 | CEO | Accept Option A (500MB cap) | P6 | Workers body limit non-negotiable; keeps `curl -T` | Option B presigned (breaks one-liner) |
| 2 | CEO | One-shot-burns-on-drop -> Known Limitation | operator | Operator accepted P-C as-is | Fix (decrement after stream) |
| 3 | CEO | WAF-only rate limiting -> Known Limitation | operator | Operator accepted P-D as-is | In-code throttle |
| 4 | CEO | Backup full-table-load -> defer to TODOS | P3 | Scaling concern, not launch-blocking; outside blast radius | Paginate now |
| 5 | Eng | Fix Content-Disposition filename encoding | P5 | Real UX bug, 3-line fix, in blast radius | Leave (ships mangled names) |
| 6 | Eng | Add index on `upload_ip_hash` | P2 | Per-upload full scan; 1-line migration, in blast radius | Leave (scan per upload) |
| 7 | Eng | De-dupe client/server size limit (inject var) | P4 | DRY; two constants drift | Leave hardcoded |
| 8 | Eng | Drop `sha256` column NOW (operator), re-add tracked in TODOS | P5 + operator | Always NULL, no consumer; honest schema. Removed from `migrations/0001_init.sql` (DB not yet deployed). | Compute it / leave NULL |
| 9 | Eng | Add `@cloudflare/vitest-pool-workers` integration suite | P1 | Headline guarantee (atomic one-shot) untested; tests are cheapest lake | Stay unit-only |
| 10 | Eng | `isReservedFilename` dead code + delete.ts stale comment -> TODOS | P5 | Trivial cleanup, not blocking | Wire it in |
| 11 | Design | UI structure sound; add upload-cancel + copy aria-labels -> TODOS | P5 | Minor polish, not blocking | Full redesign (unwarranted) |

## What already exists (sub-problem -> shipped code)

| Sub-problem | Where it lives | Status |
|---|---|---|
| Streaming upload to R2 | `handlers/upload.ts` (`BUCKET.put(..., request.body)`) | OK, no buffering |
| Atomic one-shot download | `lib/db.ts:claimDownload` (`UPDATE...RETURNING`) | OK, race-safe |
| Password protect | `lib/crypto.ts` (PBKDF2) + `handlers/unlock.ts` (signed cookie) | OK |
| Owner delete | `handlers/delete.ts` (`X-Owner-Token`, indexed) | OK |
| Knobs (expiry/downloads/pw) | `lib/knobs.ts` | OK, validated |
| TTL + cleanup | `cron/cleanup.ts` (5-min cron) | OK |
| D1 backup | `cron/backup.ts` (daily, 30d retention) | OK (scaling caveat) |
| Admin dashboard | `handlers/admin.ts` (cookie session + bearer) | OK |
| Abuse reports | `handlers/report.ts` | OK (no in-code throttle) |
| Web UI (drag-drop/progress/success) | `web/home.ts` | OK, self-contained |
| Turnstile gate (browser only) | `lib/turnstile.ts` + `upload.ts:30` | OK |
| Content negotiation (curl vs browser) | `lib/ua.ts` + per-handler | OK |

## NOT in scope (deferred -> write to TODOS.md)

- Backup pagination (currently `select * from <table>` into Worker memory -> OOM risk at scale)
- Orphaned-R2 reconciliation (failed cron deletes leave objects not counted by the ceiling) -> add R2 lifecycle rule as backstop
- Admin stats query optimization (per-request full aggregates)
- `isReservedFilename` is dead code; `delete.ts:24-27` has a self-correcting comment to clean
- Upload-cancel button; copy-button `aria-label`s
- Re-evaluating Option B (presigned 10GB) — explicitly out per premise P-A

## CEO Review (Strategy & Scope) — SELECTIVE EXPANSION

**Dream-state delta.** CURRENT: a complete, honest Bashupload clone that ships today on
~$11/mo with $0 egress. THIS PLAN leaves you one strong launch away from the 12-month
ideal. The gap to ideal is not features — it is **confidence**: the correctness guarantee
that defines the product (one download, exactly once) is unproven by tests, and abuse
defense is one un-clicked dashboard toggle away from being absent. Closing that gap is
the highest-leverage work, and it is cheap.

**Error & Rescue Registry**

| Error trigger | Code path | What the user sees | Rescued? |
|---|---|---|---|
| size > cap | `upload.ts:42` | 413 + message | yes |
| no content-length | `upload.ts:39` | 411 | yes |
| R2 put fails | `upload.ts:99` | 500 "upload failed" | yes, logged |
| D1 insert fails after R2 put | `upload.ts:120` | 500 + R2 cleanup via `waitUntil` | yes, no orphan |
| total ceiling hit | `upload.ts:70` | 503 capacity | yes |
| per-IP cap hit | `upload.ts:79` | 413 quota | yes |
| download after exhaustion | `db.ts:claimDownload` returns null | 404 | yes |
| R2 missing after claim | `download.ts:56` | 410 | credit already burned (P-C) |
| wrong password | `unlock.ts:42` | 401 | yes (no credit burned, gated first) |
| analytics write fails | `upload.ts:133`, `download.ts:81` | nothing (swallowed) | yes — must not break uploads |

**Failure Modes Registry**

| Failure mode | Severity | Status |
|---|---|---|
| One-shot credit burned on mid-download disconnect | Med | Known Limitation (P-C, accepted) |
| Unlimited password brute-force on `/unlock` | Med | Known Limitation (P-D, WAF-dependent) |
| Abuse-report spam bloats D1 | Low-Med | Known Limitation (P-D) |
| Backup OOMs on large tables | Med (future) | Deferred to TODOS |
| Orphaned R2 not counted in ceiling | Low | Deferred (lifecycle backstop) |
| `database_id` placeholder unfilled at deploy | High (one-time) | Documented in README deploy checklist |

## Design Review (7 dimensions) — `web/home.ts` + landing/admin

| Dimension | Score | Note |
|---|---|---|
| Information hierarchy | 9/10 | h1 -> tagline -> drop zone (primary) -> collapsed options (subtraction) -> curl secondary. Clean. |
| Interaction states | 8/10 | idle/drag/file-selected/progress/success/error all present. Missing: upload-cancel for big files. |
| Empty/edge states | 8/10 | not-found, locked, expired pages exist. 47-char filenames handled (`word-break`). |
| AI-slop risk | 9/10 | No generic hero/card-grid slop. Monospace, restrained palette, intentional. |
| Accessibility | 7/10 | Label-wrapped file input = keyboard-ok. Gap: copy buttons lack `aria-label`; no focus-visible styling. |
| Responsive | 8/10 | Single-column, `max-width:560px`, viewport meta. Fine on mobile. |
| Trust signals | 9/10 | Delete link surfaced with "keep this safe" warning; legal links in footer; honest size/expiry copy. |

Verdict: genuinely good, intentional design. No structural fixes needed; minor polish -> TODOS.

## Eng Review — Architecture

```
                 Hono app (src/index.ts)
                         |
   +---------+-----------+------------+----------+---------+
   |         |           |            |          |         |
 upload   download/    unlock      delete     report     admin
   |       landing       |           |          |          |
   |         |           |           |          |     (cookie/bearer
   +----+----+-----+-----+-----+-----+----+-----+      session auth)
        |          |           |          |
     lib/db    lib/crypto   lib/knobs  lib/id/ip/ua
        |          |
   +----+----+  (PBKDF2 + HMAC, ADMIN_TOKEN reused as signing key)
   |         |
  D1        R2
   ^         ^
   +-- cron/cleanup (*/5)  -- cron/backup (0 3 * * *) --+
```

**Coupling note (explicit, not a fix):** `ADMIN_TOKEN` doubles as the HMAC signing key for
both unlock cookies and admin sessions (`crypto.ts` via `unlock.ts:46`, `admin.ts:16`).
Single server secret, so not a vulnerability — but rotating the admin token silently
invalidates every outstanding unlock cookie. Acceptable for v1; note it.

**Boring-by-default verdict:** stack spends innovation tokens wisely (Workers/R2/D1 are
proven; the only "clever" bit is `UPDATE...RETURNING` for atomicity, which is correct).

## Eng Review — Confirmed bugs (auto-decided to fix; in blast radius, < 1 file each)

1. **Content-Disposition mangles filenames** — `download.ts:88`
   `filename="${encodeURIComponent(name)}"` turns `my report.pdf` into `my%20report.pdf`
   on the user's disk. Fix: emit raw (quote-escaped) `filename` plus
   `filename*=UTF-8''<encoded>`. ~3 lines.
2. **`upload_ip_hash` unindexed** — `getStorageBytesByIP` (`db.ts:84`) runs a `SUM` filtered
   by `upload_ip_hash` on **every upload** with no supporting index -> full scan that grows
   with the table. Add `create index idx_files_ip on files(upload_ip_hash) where deleted_at is null;`
3. **Client/server size limit duplicated** — `home.ts:193` hardcodes `524288000`, separate
   from `MAX_UPLOAD_BYTES`. Inject the server value into the template so they cannot drift.
4. **`sha256` column is dead** — defined in migration, plan says "computed during stream",
   never written. *(RESOLVED: dropped from `migrations/0001_init.sql` on operator call;
   re-add tracked in TODOS.md "Future features".)*

## Known Limitations (operator-accepted premises — documented, NOT fixed)

- **P-C:** one-shot download decrements the credit at `download.ts:50` *before* the R2 body
  is streamed. A client disconnect on a slow/large download consumes the only credit; the
  file is then gone. Accepted per operator; matches Bashupload behavior.
- **P-D:** no in-code rate limiting. `/unlock` accepts unlimited password attempts;
  `/report` accepts unlimited submissions. Launch safety depends on Cloudflare WAF rules
  being configured (README deploy checklist). Until then, the service is brute-forceable.

## Completion Summary

| Area | Result |
|---|---|
| Plan-vs-code divergences | 4 (sha256 dead, no chunked progress, bcrypt->PBKDF2, rate-limit deferred) |
| Confirmed code bugs | 3 to fix + 1 taste (sha256) |
| Test coverage | 48 unit + 8 integration (`vitest-pool-workers`); atomic one-shot, lifecycle, password gate, owner delete, cleanup cron now covered |
| Design | sound, minor polish deferred |
| Known limitations | 2 (operator-accepted) |
| Deferred to TODOS | 5 |
| Launch blockers | none in code beyond the user-side Cloudflare console checklist (README) |

Test plan artifact: `~/.gstack/projects/OpenShare-v2/thisisjoyjacob-master-test-plan-20260603-131043.md`

## GSTACK REVIEW REPORT

| Review | Trigger | Why | Runs | Status | Findings |
|--------|---------|-----|------|--------|----------|
| CEO Review | `/autoplan` | Scope & strategy | 1 | clean | premises confirmed; 5 deferred |
| Codex Review | `/codex review` | Independent 2nd opinion | 0 | unavailable | no OPENAI_API_KEY — single-reviewer mode |
| Eng Review | `/autoplan` | Architecture & tests | 1 | findings | 3 bug fixes + 1 taste + critical test gap |
| Design Review | `/autoplan` | UI/UX gaps | 1 | clean | sound; minor polish deferred |

**VERDICT:** Reviewed. 3 confirmed bugs to fix, 1 taste call (sha256 column), 1 critical
test gap (atomic one-shot untested). 2 operator-accepted known limitations. No code
launch-blockers beyond the user-side Cloudflare console checklist in README.
