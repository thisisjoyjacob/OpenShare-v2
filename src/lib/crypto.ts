// Password hashing via PBKDF2-SHA256 (Web Crypto). bcrypt isn't available on
// Workers (no native module) and Argon2 needs a WASM build — PBKDF2 with
// enough iterations is fine for this threat model (random IDs, short TTL).

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;

function bytesToHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    out[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return out;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function pbkdf2(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    HASH_BYTES * 8,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = parseInt(parts[1]!, 10);
  if (!Number.isFinite(iterations) || iterations < 1000) return false;
  const salt = hexToBytes(parts[2]!);
  const expectedHex = parts[3]!;
  const actual = await pbkdf2(password, salt, iterations);
  return timingSafeStringEqual(expectedHex, bytesToHex(actual));
}

// ---- Signed unlock cookies ----
// Token format: `{id}.{expiresUnix}.{hmacHex}` where hmacHex = HMAC-SHA256
// of `{id}.{expiresUnix}` keyed by ADMIN_TOKEN (re-used as cookie signing key).

const DEFAULT_COOKIE_TTL_SECONDS = 600; // 10 minutes

async function hmac(key: string, message: string): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
  const sig = await crypto.subtle.sign(
    'HMAC',
    cryptoKey,
    new TextEncoder().encode(message),
  );
  return bytesToHex(new Uint8Array(sig));
}

export async function signUnlockToken(
  signingKey: string,
  subject: string,
  maxAgeSeconds: number = DEFAULT_COOKIE_TTL_SECONDS,
): Promise<{ value: string; maxAge: number }> {
  const expires = Math.floor(Date.now() / 1000) + maxAgeSeconds;
  const payload = `${subject}.${expires}`;
  const sig = await hmac(signingKey, payload);
  return { value: `${payload}.${sig}`, maxAge: maxAgeSeconds };
}

export async function verifyUnlockToken(
  signingKey: string,
  subject: string,
  token: string,
): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [tokSubject, expiresStr, sig] = parts as [string, string, string];
  if (tokSubject !== subject) return false;
  const expires = parseInt(expiresStr, 10);
  if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) return false;
  const expectedSig = await hmac(signingKey, `${tokSubject}.${expiresStr}`);
  return timingSafeStringEqual(sig, expectedSig);
}
