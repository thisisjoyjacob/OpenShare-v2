// Integration tests: real worker (SELF) against real D1 + R2 in workerd.
// Covers the correctness properties that unit tests can't reach — above all
// the atomic one-shot download.
import { SELF, env } from 'cloudflare:test';
import { describe, it, expect } from 'vitest';
import { claimDownload, insertFile } from '../../src/lib/db';

const CURL = { 'user-agent': 'curl/8.0' };

async function upload(
  name: string,
  body: string,
  headers: Record<string, string> = {},
): Promise<{ id: string; ownerToken: string; status: number }> {
  const res = await SELF.fetch(`https://freeshare.biz/${name}`, {
    method: 'PUT',
    headers: { ...CURL, 'content-type': 'text/plain', ...headers },
    body,
  });
  const text = (await res.text()).trim();
  // curl responses are the plain URL: https://freeshare.biz/<id>
  const id = text.split('/').pop() ?? '';
  return { id, ownerToken: res.headers.get('X-Owner-Token') ?? '', status: res.status };
}

async function downloadsUsed(id: string): Promise<number | null> {
  const row = await env.DB.prepare(
    'select downloads_used from files where id = ?1',
  ).bind(id).first<{ downloads_used: number }>();
  return row ? row.downloads_used : null;
}

describe('upload + one-shot download lifecycle', () => {
  it('uploads, downloads once, then 404s (one-shot exhausted)', async () => {
    const { id, ownerToken, status } = await upload('hello.txt', 'hello world');
    expect(status).toBe(201);
    expect(id).toMatch(/^[0-9A-Za-z]{12}$/);
    expect(ownerToken).toMatch(/^[0-9a-f]{64}$/);

    const first = await SELF.fetch(`https://freeshare.biz/${id}/raw`, { headers: CURL });
    expect(first.status).toBe(200);
    expect(await first.text()).toBe('hello world');

    const second = await SELF.fetch(`https://freeshare.biz/${id}/raw`, { headers: CURL });
    expect(second.status).toBe(404);
  });

  it('rejects upload with no content-length', async () => {
    // ReadableStream body has no fixed length -> no content-length header.
    const stream = new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode('x')); c.close(); },
    });
    const res = await SELF.fetch('https://freeshare.biz/x.txt', {
      method: 'PUT', headers: CURL, body: stream,
    });
    expect(res.status).toBe(411);
  });
});

describe('atomic one-shot under concurrency (DB layer)', () => {
  // Exercises claimDownload directly: this is the race-safe UPDATE...RETURNING
  // that guarantees a one-shot file is claimed exactly once. We test it at the
  // DB layer (not via SELF) so the handler's post-response waitUntil cleanup
  // doesn't interleave with the pool's per-test isolated storage.
  it('exactly one of N concurrent claims wins on a one-shot file', async () => {
    const id = 'Race12345678';
    await insertFile(env as never, {
      id,
      storage_key: `${id}/race.txt`,
      original_name: 'race.txt',
      size_bytes: 9,
      content_type: 'text/plain',
      max_downloads: 1,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      owner_token: 'a'.repeat(64),
      upload_ip_hash: null,
      uploader_ua_class: 'curl',
      password_hash: null,
    });

    const claims = await Promise.all(
      Array.from({ length: 8 }, () => claimDownload(env as never, id)),
    );
    const won = claims.filter((c) => c !== null);

    expect(won.length).toBe(1);
    expect(await downloadsUsed(id)).toBe(1);
  });
});

describe('password gate', () => {
  it('wrong/no password does not burn a download credit', async () => {
    const { id } = await upload('secret.txt', 'classified', { 'X-Password': 'hunter2' });

    const denied = await SELF.fetch(`https://freeshare.biz/${id}/raw`, { headers: CURL });
    expect(denied.status).toBe(401);
    expect(await downloadsUsed(id)).toBe(0); // credit intact

    // Unlock with the correct password, capture the cookie, then download.
    const unlock = await SELF.fetch(`https://freeshare.biz/${id}/unlock`, {
      method: 'POST',
      headers: { ...CURL, 'content-type': 'application/x-www-form-urlencoded' },
      body: 'password=hunter2',
      redirect: 'manual',
    });
    expect([200, 303]).toContain(unlock.status);
    const setCookie = unlock.headers.get('Set-Cookie') ?? '';
    const cookie = setCookie.split(';')[0];
    expect(cookie).toContain(`unlock_${id}=`);

    const ok = await SELF.fetch(`https://freeshare.biz/${id}/raw`, {
      headers: { ...CURL, Cookie: cookie },
    });
    expect(ok.status).toBe(200);
    expect(await ok.text()).toBe('classified');
  });
});

describe('owner delete', () => {
  it('only the owner token can delete; deleted files 404', async () => {
    const { id, ownerToken } = await upload('mine.txt', 'data');

    const wrong = await SELF.fetch(`https://freeshare.biz/${id}`, {
      method: 'DELETE', headers: { ...CURL, 'X-Owner-Token': 'deadbeef' },
    });
    expect(wrong.status).toBe(404);

    const right = await SELF.fetch(`https://freeshare.biz/${id}`, {
      method: 'DELETE', headers: { ...CURL, 'X-Owner-Token': ownerToken },
    });
    expect(right.status).toBe(200);

    const after = await SELF.fetch(`https://freeshare.biz/${id}/raw`, { headers: CURL });
    expect(after.status).toBe(404);
  });
});

describe('knob validation end-to-end', () => {
  it('rejects an invalid expiry with 400', async () => {
    const res = await SELF.fetch('https://freeshare.biz/bad.txt', {
      method: 'PUT',
      headers: { ...CURL, 'content-type': 'text/plain', 'X-Expires': 'banana' },
      body: 'x',
    });
    expect(res.status).toBe(400);
  });
});
