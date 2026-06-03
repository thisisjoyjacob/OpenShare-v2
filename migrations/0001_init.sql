-- Openshare v2 / freeshare.biz initial schema
-- D1 / SQLite. All timestamps are unix seconds.

create table files (
  id              text primary key,                       -- base62(12)
  storage_key     text not null,                          -- R2 object key
  original_name   text not null,
  size_bytes      integer not null,
  content_type    text,
  password_hash   text,                                   -- PBKDF2-SHA256, nullable
  max_downloads   integer not null default 1,             -- 0 = unlimited
  downloads_used  integer not null default 0,
  expires_at      integer not null,
  owner_token     text not null,                          -- 32-byte hex
  created_at      integer not null default (unixepoch()),
  deleted_at      integer,
  upload_ip_hash  text,
  uploader_ua_class text                                  -- 'curl' | 'browser' | 'other'
);

create index idx_files_expires_active
  on files (expires_at)
  where deleted_at is null;

create index idx_files_owner_token
  on files (owner_token);

-- Per-IP storage cap sums size_bytes filtered by upload_ip_hash on every upload.
create index idx_files_ip_active
  on files (upload_ip_hash)
  where deleted_at is null;

create table abuse_reports (
  id                text primary key,
  file_id           text not null,
  reason            text not null,
  reporter_ip_hash  text,
  created_at        integer not null default (unixepoch()),
  resolved_at       integer
);

create index idx_abuse_unresolved
  on abuse_reports (created_at)
  where resolved_at is null;
