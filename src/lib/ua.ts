export type UAClass = 'curl' | 'browser' | 'other';

export function classifyUA(ua: string | null | undefined): UAClass {
  if (!ua) return 'other';
  const lower = ua.toLowerCase();
  if (lower.startsWith('curl/') || lower.includes('wget/')) return 'curl';
  if (lower.includes('mozilla/')) return 'browser';
  return 'other';
}

export function isCurlClient(ua: string | null | undefined): boolean {
  return classifyUA(ua) === 'curl';
}
