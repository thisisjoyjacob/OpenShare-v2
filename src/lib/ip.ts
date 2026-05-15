export function getClientIP(headers: Headers): string {
  return headers.get('CF-Connecting-IP')
    ?? headers.get('X-Forwarded-For')?.split(',')[0]?.trim()
    ?? 'unknown';
}

// 64-bit truncated SHA-256(ip + salt). Enough to be ban-able and dedupe per-IP
// rate limits, not enough to be a stable user identifier.
export async function hashIP(ip: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${ip}|${salt}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
