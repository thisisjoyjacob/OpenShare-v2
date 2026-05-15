import { describe, it, expect } from 'vitest';
import {
  generateFileId,
  generateOwnerToken,
  looksLikeId,
  isReservedFilename,
  sanitizeFilename,
} from '../src/lib/id';

describe('generateFileId', () => {
  it('returns 12 base62 characters', () => {
    const id = generateFileId();
    expect(id).toMatch(/^[0-9A-Za-z]{12}$/);
  });

  it('produces distinct IDs over many calls', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) seen.add(generateFileId());
    expect(seen.size).toBe(1000);
  });
});

describe('generateOwnerToken', () => {
  it('returns 64 hex chars', () => {
    expect(generateOwnerToken()).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('looksLikeId', () => {
  it('accepts valid 12-char ids', () => {
    expect(looksLikeId('abc123XYZ987')).toBe(true);
    expect(looksLikeId(generateFileId())).toBe(true);
  });

  it('rejects wrong length', () => {
    expect(looksLikeId('abc')).toBe(false);
    expect(looksLikeId('abc123XYZ9876')).toBe(false);
  });

  it('rejects non-base62 chars', () => {
    expect(looksLikeId('abc-123XYZ98')).toBe(false);
    expect(looksLikeId('abc_123XYZ98')).toBe(false);
  });

  it('rejects null/undefined', () => {
    expect(looksLikeId(null)).toBe(false);
    expect(looksLikeId(undefined)).toBe(false);
    expect(looksLikeId('')).toBe(false);
  });
});

describe('isReservedFilename', () => {
  it('flags reserved names case-insensitively', () => {
    expect(isReservedFilename('admin')).toBe(true);
    expect(isReservedFilename('ADMIN')).toBe(true);
    expect(isReservedFilename('healthz')).toBe(true);
  });

  it('allows normal filenames', () => {
    expect(isReservedFilename('report.pdf')).toBe(false);
    expect(isReservedFilename('myfile.zip')).toBe(false);
  });
});

describe('sanitizeFilename', () => {
  it('strips path components', () => {
    expect(sanitizeFilename('/etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('C:\\Users\\foo\\file.txt')).toBe('file.txt');
  });

  it('replaces unsafe chars', () => {
    expect(sanitizeFilename('my file (1).zip')).toBe('my_file__1_.zip');
  });

  it('caps length at 255', () => {
    const name = 'a'.repeat(500) + '.txt';
    const out = sanitizeFilename(name);
    expect(out.length).toBeLessThanOrEqual(255);
  });

  it('falls back to "upload" for empty / undefined', () => {
    expect(sanitizeFilename(undefined)).toBe('upload');
    expect(sanitizeFilename('')).toBe('upload');
    expect(sanitizeFilename('!!!')).toBe('___');
  });
});
