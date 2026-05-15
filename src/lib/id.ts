const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

// base62(12) → 62^12 ≈ 3.2 × 10^21 possibilities. Effectively unenumerable.
// Small bias from `% 62` is irrelevant at this address-space size.
export function generateFileId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) {
    out += ALPHABET[b % 62]!;
  }
  return out;
}

// 32-byte hex token returned to uploader. Required for owner-delete.
export function generateOwnerToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const RESERVED_FILENAMES = new Set([
  'admin', 'api', 'healthz', 'favicon.ico', 'robots.txt', 'legal',
  'index', 'index.html', '_app', 'manifest.json',
]);

const ID_PATTERN = /^[0-9A-Za-z]{12}$/;
export function looksLikeId(s: string | undefined | null): s is string {
  return !!s && ID_PATTERN.test(s);
}

export function isReservedFilename(name: string): boolean {
  return RESERVED_FILENAMES.has(name.toLowerCase());
}

export function sanitizeFilename(raw: string | undefined): string {
  if (!raw) return 'upload';
  const basename = raw.split(/[/\\]/).pop() ?? 'upload';
  // Keep word chars, dots, hyphens, underscores; replace everything else.
  const cleaned = basename.replace(/[^\w.\-]/g, '_').slice(0, 255);
  return cleaned || 'upload';
}
