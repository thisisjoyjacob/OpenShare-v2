import { describe, it, expect } from 'vitest';
import { parseExpirySeconds, parseMaxDownloads, KnobError } from '../src/lib/knobs';

const DEFAULT = 259200; // 3d
const MAX = 1209600;    // 14d

describe('parseExpirySeconds', () => {
  it('returns default for undefined', () => {
    expect(parseExpirySeconds(undefined, DEFAULT, MAX)).toBe(DEFAULT);
  });

  it('parses seconds', () => {
    expect(parseExpirySeconds('3600', DEFAULT, MAX)).toBe(3600);
  });

  it('parses minutes / hours / days', () => {
    expect(parseExpirySeconds('5m', DEFAULT, MAX)).toBe(300);
    expect(parseExpirySeconds('2h', DEFAULT, MAX)).toBe(7200);
    expect(parseExpirySeconds('7d', DEFAULT, MAX)).toBe(7 * 86400);
  });

  it('accepts uppercase unit', () => {
    expect(parseExpirySeconds('1H', DEFAULT, MAX)).toBe(3600);
  });

  it('rejects garbage', () => {
    expect(() => parseExpirySeconds('forever', DEFAULT, MAX)).toThrow(KnobError);
    expect(() => parseExpirySeconds('-5d', DEFAULT, MAX)).toThrow(KnobError);
    expect(() => parseExpirySeconds('5y', DEFAULT, MAX)).toThrow(KnobError);
  });

  it('rejects below minimum (60s)', () => {
    expect(() => parseExpirySeconds('30', DEFAULT, MAX)).toThrow(/at least 60/);
  });

  it('rejects above maximum', () => {
    expect(() => parseExpirySeconds('30d', DEFAULT, MAX)).toThrow(/exceed/);
  });
});

describe('parseMaxDownloads', () => {
  it('returns default for undefined', () => {
    expect(parseMaxDownloads(undefined, 1, false)).toBe(1);
  });

  it('parses positive integer', () => {
    expect(parseMaxDownloads('5', 1, false)).toBe(5);
  });

  it('allows 0 only for admin', () => {
    expect(parseMaxDownloads('0', 1, true)).toBe(0);
    expect(() => parseMaxDownloads('0', 1, false)).toThrow(/admin/);
  });

  it('rejects negative', () => {
    expect(() => parseMaxDownloads('-1', 1, false)).toThrow(KnobError);
  });

  it('rejects > 1000', () => {
    expect(() => parseMaxDownloads('5000', 1, false)).toThrow(/1000/);
  });

  it('rejects non-numeric', () => {
    expect(() => parseMaxDownloads('many', 1, false)).toThrow(KnobError);
  });
});
