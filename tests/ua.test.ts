import { describe, it, expect } from 'vitest';
import { classifyUA, isCurlClient } from '../src/lib/ua';

describe('classifyUA', () => {
  it('detects curl', () => {
    expect(classifyUA('curl/8.0.1')).toBe('curl');
    expect(classifyUA('CURL/7.88')).toBe('curl');
  });

  it('detects wget as curl-class', () => {
    expect(classifyUA('Wget/1.21.3')).toBe('curl');
  });

  it('detects browsers', () => {
    expect(classifyUA('Mozilla/5.0 (Macintosh; Intel Mac OS X)')).toBe('browser');
    expect(classifyUA('Mozilla/5.0 (Windows NT 10.0)')).toBe('browser');
  });

  it('catches the rest as "other"', () => {
    expect(classifyUA(null)).toBe('other');
    expect(classifyUA(undefined)).toBe('other');
    expect(classifyUA('PostmanRuntime/7.0')).toBe('other');
  });
});

describe('isCurlClient', () => {
  it('mirrors classifyUA', () => {
    expect(isCurlClient('curl/8.0')).toBe(true);
    expect(isCurlClient('Mozilla/5.0')).toBe(false);
    expect(isCurlClient(null)).toBe(false);
  });
});
