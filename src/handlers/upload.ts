import type { Context } from 'hono';
import type { Bindings } from '../index';
import { generateFileId, generateOwnerToken, sanitizeFilename } from '../lib/id';
import { insertFile, getTotalStorageBytes, getStorageBytesByIP } from '../lib/db';
import { classifyUA, isCurlClient } from '../lib/ua';
import { hashIP, getClientIP } from '../lib/ip';
import { hashPassword } from '../lib/crypto';
import {
  KnobError,
  parseExpirySeconds,
  parseMaxDownloads,
  getHeaderOrQuery,
} from '../lib/knobs';
import { verifyTurnstile } from '../lib/turnstile';

type Ctx = Context<{ Bindings: Bindings }>;

function isAdmin(c: Ctx): boolean {
  return c.req.header('Authorization') === `Bearer ${c.env.ADMIN_TOKEN}`;
}

export async function handleUpload(c: Ctx): Promise<Response> {
  const ua = c.req.header('user-agent') ?? null;
  const curl = isCurlClient(ua);
  const fail = (status: 400 | 401 | 411 | 413 | 500 | 503, msg: string) =>
    curl ? c.text(`${msg}\n`, status) : c.json({ error: msg }, status);

  // Turnstile is required for browser uploads if configured.
  // Curl users skip it (no captcha). Admins skip it.
  if (!curl && !isAdmin(c) && c.env.TURNSTILE_SECRET_KEY) {
    const tsToken = c.req.header('X-Turnstile-Token');
    if (!tsToken) return fail(401, 'captcha required');
    const ok = await verifyTurnstile(tsToken, c.env.TURNSTILE_SECRET_KEY, getClientIP(c.req.raw.headers));
    if (!ok) return fail(401, 'captcha verification failed');
  }

  const maxBytes = parseInt(c.env.MAX_UPLOAD_BYTES, 10);
  const contentLengthStr = c.req.header('content-length');
  if (!contentLengthStr) return fail(411, 'content-length required');
  const size = parseInt(contentLengthStr, 10);
  if (!Number.isFinite(size) || size <= 0) return fail(400, 'invalid content-length');
  if (size > maxBytes) return fail(413, `file exceeds maximum size of ${maxBytes} bytes`);

  // Parse upload knobs
  const url = new URL(c.req.url);
  const headers = c.req.raw.headers;
  let expirySeconds: number;
  let maxDownloads: number;
  try {
    expirySeconds = parseExpirySeconds(
      getHeaderOrQuery(headers, url, 'X-Expires', 'expires'),
      parseInt(c.env.DEFAULT_EXPIRY_SECONDS, 10),
      parseInt(c.env.MAX_EXPIRY_SECONDS, 10),
    );
    maxDownloads = parseMaxDownloads(
      getHeaderOrQuery(headers, url, 'X-Max-Downloads', 'downloads'),
      parseInt(c.env.DEFAULT_MAX_DOWNLOADS, 10),
      isAdmin(c),
    );
  } catch (e) {
    if (e instanceof KnobError) return fail(400, e.message);
    throw e;
  }

  const passwordRaw = getHeaderOrQuery(headers, url, 'X-Password', 'password');
  const passwordHash = passwordRaw ? await hashPassword(passwordRaw) : null;

  const ceiling = parseInt(c.env.STORAGE_CEILING_BYTES, 10);
  const used = await getTotalStorageBytes(c.env);
  if (used + size > ceiling) return fail(503, 'service capacity reached, try again later');

  // Per-IP storage cap (skip for admin)
  const ip = getClientIP(c.req.raw.headers);
  const ipHashValue = await hashIP(ip, c.env.IP_HASH_SALT);
  if (!isAdmin(c)) {
    const perIpCap = parseInt(c.env.PER_IP_STORAGE_CAP_BYTES, 10);
    if (Number.isFinite(perIpCap) && perIpCap > 0) {
      const ipUsed = await getStorageBytesByIP(c.env, ipHashValue);
      if (ipUsed + size > perIpCap) {
        return fail(413, `your IP has reached its storage quota of ${perIpCap} bytes`);
      }
    }
  }

  if (!c.req.raw.body) return fail(400, 'empty body');

  const id = generateFileId();
  const ownerToken = generateOwnerToken();
  const filename = sanitizeFilename(c.req.param('filename'));
  const storageKey = `${id}/${filename}`;
  const contentType = c.req.header('content-type') ?? 'application/octet-stream';
  const expiresAt = Math.floor(Date.now() / 1000) + expirySeconds;

  try {
    await c.env.BUCKET.put(storageKey, c.req.raw.body, {
      httpMetadata: { contentType },
      customMetadata: { originalName: filename, ownerToken, id },
    });
  } catch (err) {
    console.error('R2 put failed', err);
    return fail(500, 'upload failed');
  }

  const uaClass = classifyUA(ua);

  try {
    await insertFile(c.env, {
      id,
      storage_key: storageKey,
      original_name: filename,
      size_bytes: size,
      content_type: contentType,
      max_downloads: maxDownloads,
      expires_at: expiresAt,
      owner_token: ownerToken,
      upload_ip_hash: ipHashValue,
      uploader_ua_class: uaClass,
      password_hash: passwordHash,
    });
  } catch (err) {
    console.error('D1 insert failed; cleaning up R2', err);
    c.executionCtx.waitUntil(c.env.BUCKET.delete(storageKey).catch(() => {}));
    return fail(500, 'upload failed');
  }

  // Analytics event (Phase 5 reads these)
  try {
    c.env.ANALYTICS.writeDataPoint({
      blobs: ['upload', id, uaClass, contentType],
      doubles: [size, maxDownloads, expirySeconds],
      indexes: [ipHashValue],
    });
  } catch {
    // Analytics write failure must not break uploads
  }

  const publicUrl = `${c.env.BASE_URL}/${id}`;
  if (curl) {
    return new Response(`${publicUrl}\n`, {
      status: 201,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Owner-Token': ownerToken,
        'X-Expires-At': String(expiresAt),
      },
    });
  }
  return c.json(
    {
      id,
      url: publicUrl,
      owner_token: ownerToken,
      expires_at: expiresAt,
      size_bytes: size,
      original_name: filename,
      max_downloads: maxDownloads,
      has_password: passwordHash !== null,
    },
    201,
    { 'X-Owner-Token': ownerToken },
  );
}
