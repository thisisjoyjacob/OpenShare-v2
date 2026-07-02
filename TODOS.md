# TODOS — freeshare.biz

Deferred items from /autoplan review (2026-06-03, commit 6d8e139). Not launch-blocking.

## Scaling (revisit when traffic grows)
- [ ] **Backup pagination** — `cron/backup.ts` does `select * from <table>` into Worker
      memory then `JSON.stringify`. OOM risk on 128MB Worker as tables grow. Stream/paginate.
- [ ] **Orphaned-R2 reconciliation** — failed cron/owner deletes leave R2 objects that the
      storage ceiling (`db.ts:getTotalStorageBytes`, counts `deleted_at is null`) never sees.
      Add an R2 lifecycle rule as a backstop, or a periodic reconcile sweep.
- [ ] **Admin stats query** — `admin.ts:loadStats` runs full `count(*)`/`sum()` aggregates
      per dashboard load. Fine now; cache or precompute at scale.

## Future features
- [ ] **Re-add `sha256`** — dropped from the schema 2026-06-03 (was always NULL, no consumer).
      Re-add via a new migration when a feature needs it: download integrity verification
      (`X-Checksum` header / verify-on-download) or R2 dedup. Compute by teeing the upload
      stream through `crypto.subtle.digest('SHA-256', ...)` in `handlers/upload.ts`.

## Cleanup
- [ ] **Dead code** — `lib/id.ts:isReservedFilename` is defined + tested but never called
      (filename isn't used for routing). Remove, or wire into upload if intended.
- [ ] **Stale comment** — `handlers/delete.ts:24-27` contains a self-correcting parenthetical;
      rewrite cleanly.

## Design polish
- [ ] **Upload cancel** — no way to abort an in-flight upload (`web/home.ts`). Add an
      abort button wired to `xhr.abort()`.
- [ ] **A11y** — copy buttons lack `aria-label`; add `:focus-visible` styling on interactive
      elements in `web/home.ts` and landing/admin pages.

## Confirmed bugs (from review — fix before or shortly after launch)
- [ ] `download.ts:88` Content-Disposition encodes spaces into the saved filename. Use
      `filename*=UTF-8''<encoded>`.
- [ ] Add index `idx_files_ip on files(upload_ip_hash) where deleted_at is null` (per-upload scan).
- [x] De-duplicate the upload limit: `web/home.ts` already derives `maxMb`/`MAX_BYTES` from the
      `MAX_UPLOAD_BYTES` param passed in from `index.ts`; nothing hardcoded left to fix.

## Tests (highest leverage — see test plan artifact)
- [x] Added `@cloudflare/vitest-pool-workers` (2026-06-03). Integration suite covers:
      atomic one-shot decrement (DB-layer concurrency), upload/download lifecycle,
      411 on no content-length, password gate (no credit burned), owner delete,
      knob validation, and the cleanup cron (R2+D1, expired + exhausted).
      48 unit + 8 integration = 56 tests passing.
      Artifact: `~/.gstack/projects/OpenShare-v2/thisisjoyjacob-master-test-plan-20260603-131043.md`
- [ ] Remaining test gaps (lower priority): admin auth/force-delete handlers,
      per-IP + total storage caps end-to-end, backup cron dump shape, R2-missing-after-claim (410).
