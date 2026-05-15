// Parse upload knobs (expiry, max-downloads, password) from headers + query.

export class KnobError extends Error {}

export function parseExpirySeconds(
  input: string | undefined,
  defaultSec: number,
  maxSec: number,
): number {
  if (!input) return defaultSec;
  const m = input.trim().match(/^(\d+)\s*([smhdSMHD]?)$/);
  if (!m) throw new KnobError('invalid expiry; use e.g. "24h", "7d", "3600"');
  const n = parseInt(m[1]!, 10);
  const unit = (m[2] || 's').toLowerCase();
  const mult: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  const seconds = n * mult[unit]!;
  if (seconds < 60) throw new KnobError('expiry must be at least 60 seconds');
  if (seconds > maxSec) {
    throw new KnobError(`expiry must not exceed ${Math.floor(maxSec / 86400)} days`);
  }
  return seconds;
}

export function parseMaxDownloads(
  input: string | undefined,
  defaultVal: number,
  isAdmin: boolean,
): number {
  if (!input) return defaultVal;
  const n = parseInt(input, 10);
  if (!Number.isFinite(n) || n < 0) {
    throw new KnobError('max-downloads must be a non-negative integer');
  }
  if (n === 0 && !isAdmin) {
    throw new KnobError('unlimited downloads (0) requires admin privileges');
  }
  if (n > 1000) throw new KnobError('max-downloads cannot exceed 1000');
  return n;
}

export function getHeaderOrQuery(
  headers: Headers,
  url: URL,
  headerName: string,
  queryName: string,
): string | undefined {
  return headers.get(headerName) ?? url.searchParams.get(queryName) ?? undefined;
}
