import { describe, it, expect } from 'vitest';
import { hashIP, getClientIP } from '../src/lib/ip';

describe('hashIP', () => {
  it('returns 16 hex chars (64 bits truncated)', async () => {
    const h = await hashIP('1.2.3.4', 'some-salt');
    expect(h).toMatch(/^[0-9a-f]{16}$/);
  });

  it('different salts produce different hashes', async () => {
    const a = await hashIP('1.2.3.4', 'salt-a');
    const b = await hashIP('1.2.3.4', 'salt-b');
    expect(a).not.toBe(b);
  });

  it('same salt + ip produces stable hash', async () => {
    const a = await hashIP('1.2.3.4', 'salt');
    const b = await hashIP('1.2.3.4', 'salt');
    expect(a).toBe(b);
  });
});

describe('getClientIP', () => {
  it('prefers CF-Connecting-IP', () => {
    const h = new Headers({
      'CF-Connecting-IP': '1.2.3.4',
      'X-Forwarded-For': '5.6.7.8, 9.10.11.12',
    });
    expect(getClientIP(h)).toBe('1.2.3.4');
  });

  it('falls back to first X-Forwarded-For', () => {
    const h = new Headers({ 'X-Forwarded-For': '5.6.7.8, 9.10.11.12' });
    expect(getClientIP(h)).toBe('5.6.7.8');
  });

  it('returns "unknown" if no header', () => {
    expect(getClientIP(new Headers())).toBe('unknown');
  });
});
