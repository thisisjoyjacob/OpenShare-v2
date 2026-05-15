import type { Bindings } from '../index';

export type NewFileRow = {
  id: string;
  storage_key: string;
  original_name: string;
  size_bytes: number;
  content_type: string | null;
  max_downloads: number;
  expires_at: number;
  owner_token: string;
  upload_ip_hash: string | null;
  uploader_ua_class: string;
  password_hash: string | null;
};

export async function insertFile(env: Bindings, row: NewFileRow): Promise<void> {
  await env.DB.prepare(
    `insert into files (
       id, storage_key, original_name, size_bytes, content_type,
       max_downloads, expires_at, owner_token,
       upload_ip_hash, uploader_ua_class, password_hash
     ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    row.id, row.storage_key, row.original_name, row.size_bytes, row.content_type,
    row.max_downloads, row.expires_at, row.owner_token,
    row.upload_ip_hash, row.uploader_ua_class, row.password_hash,
  ).run();
}

export type DownloadClaim = {
  storage_key: string;
  content_type: string | null;
  original_name: string;
  password_hash: string | null;
  size_bytes: number;
  downloads_used: number;
  max_downloads: number;
};

// Atomic: increments downloads_used and returns the row IFF the file is still
// downloadable. Single-statement UPDATE…RETURNING is race-safe.
export async function claimDownload(env: Bindings, id: string): Promise<DownloadClaim | null> {
  const result = await env.DB.prepare(
    `update files
        set downloads_used = downloads_used + 1
      where id = ?1
        and deleted_at is null
        and expires_at > unixepoch()
        and (max_downloads = 0 or downloads_used < max_downloads)
      returning storage_key, content_type, original_name, password_hash,
               size_bytes, downloads_used, max_downloads`,
  ).bind(id).first<DownloadClaim>();
  return result ?? null;
}

export type FileMeta = {
  original_name: string;
  size_bytes: number;
  content_type: string | null;
  expires_at: number;
  max_downloads: number;
  downloads_used: number;
  has_password: number;
};

export async function getFileMeta(env: Bindings, id: string): Promise<FileMeta | null> {
  return await env.DB.prepare(
    `select original_name, size_bytes, content_type, expires_at,
            max_downloads, downloads_used,
            case when password_hash is null then 0 else 1 end as has_password
       from files
      where id = ?1 and deleted_at is null and expires_at > unixepoch()`,
  ).bind(id).first<FileMeta>();
}

export async function getTotalStorageBytes(env: Bindings): Promise<number> {
  const row = await env.DB.prepare(
    `select coalesce(sum(size_bytes), 0) as total from files where deleted_at is null`,
  ).first<{ total: number }>();
  return row?.total ?? 0;
}

export async function getStorageBytesByIP(
  env: Bindings,
  ipHash: string,
): Promise<number> {
  const row = await env.DB.prepare(
    `select coalesce(sum(size_bytes), 0) as total
       from files
      where deleted_at is null
        and upload_ip_hash = ?1`,
  ).bind(ipHash).first<{ total: number }>();
  return row?.total ?? 0;
}

export async function markDeleted(env: Bindings, id: string): Promise<void> {
  await env.DB.prepare(
    `update files set deleted_at = unixepoch() where id = ?1 and deleted_at is null`,
  ).bind(id).run();
}
