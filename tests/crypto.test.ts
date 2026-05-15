import { describe, it, expect } from 'vitest';
import {
  hashPassword,
  verifyPassword,
  signUnlockToken,
  verifyUnlockToken,
} from '../src/lib/crypto';

describe('password hashing', () => {
  it('hashes and verifies correctly', async () => {
    const hash = await hashPassword('hunter2');
    expect(hash).toMatch(/^pbkdf2\$100000\$[0-9a-f]+\$[0-9a-f]+$/);
    expect(await verifyPassword('hunter2', hash)).toBe(true);
  });

  it('rejects wrong password', async () => {
    const hash = await hashPassword('hunter2');
    expect(await verifyPassword('wrong', hash)).toBe(false);
    expect(await verifyPassword('', hash)).toBe(false);
  });

  it('produces different hashes for same password (salt)', async () => {
    const a = await hashPassword('same');
    const b = await hashPassword('same');
    expect(a).not.toBe(b);
    expect(await verifyPassword('same', a)).toBe(true);
    expect(await verifyPassword('same', b)).toBe(true);
  });

  it('returns false on malformed hash', async () => {
    expect(await verifyPassword('x', 'garbage')).toBe(false);
    expect(await verifyPassword('x', 'wrongscheme$100$abcd$1234')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2$10$abcd$1234')).toBe(false); // too few iterations
  });
});

describe('unlock token signing', () => {
  const KEY = 'test-signing-key-must-be-long-enough';

  it('round-trips', async () => {
    const tok = await signUnlockToken(KEY, 'file-id-abc');
    expect(await verifyUnlockToken(KEY, 'file-id-abc', tok.value)).toBe(true);
  });

  it('rejects token for a different subject', async () => {
    const tok = await signUnlockToken(KEY, 'file-id-abc');
    expect(await verifyUnlockToken(KEY, 'file-id-xyz', tok.value)).toBe(false);
  });

  it('rejects token signed with a different key', async () => {
    const tok = await signUnlockToken(KEY, 'file-id-abc');
    expect(await verifyUnlockToken('other-key', 'file-id-abc', tok.value)).toBe(false);
  });

  it('rejects tampered signature', async () => {
    const tok = await signUnlockToken(KEY, 'file-id-abc');
    const tampered = tok.value.slice(0, -2) + 'ff';
    expect(await verifyUnlockToken(KEY, 'file-id-abc', tampered)).toBe(false);
  });

  it('rejects malformed token shapes', async () => {
    expect(await verifyUnlockToken(KEY, 'x', 'one-piece')).toBe(false);
    expect(await verifyUnlockToken(KEY, 'x', 'two.pieces')).toBe(false);
    expect(await verifyUnlockToken(KEY, 'x', '')).toBe(false);
  });

  it('expired token is rejected', async () => {
    // -1s TTL -> already expired by the time we verify
    const tok = await signUnlockToken(KEY, 'sub', -1);
    expect(await verifyUnlockToken(KEY, 'sub', tok.value)).toBe(false);
  });

  it('custom maxAge is respected', async () => {
    const tok = await signUnlockToken(KEY, 'sub', 86400);
    expect(tok.maxAge).toBe(86400);
  });
});
