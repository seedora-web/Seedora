import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE_NAME = 'seedora_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

// Compares SHA-256 digests so the comparison is constant-time AND does not leak length.
function safeEqual(a: string, b: string): boolean {
  const hA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hA, hB);
}

// Values copied from .env.example / README must never be accepted in production.
const KNOWN_WEAK_VALUES = [
  'sdr-9f4k2x8m7q1v5p3z9w6c',
  'ChangeMeToAStrongPassword!2026',
  'replace-with-a-random-64-char-secret-string-for-hmac-signing',
];

function envIsStrong(e: { slug: string; email: string; password: string; sessionSecret: string }): boolean {
  if (KNOWN_WEAK_VALUES.some((w) => [e.slug, e.password, e.sessionSecret].includes(w))) return false;
  if (e.slug.length < 16) return false;
  if (e.password.length < 12) return false;
  if (e.sessionSecret.length < 32) return false;
  return true;
}

export function getAdminEnv() {
  const slug = process.env.ADMIN_PORTAL_SLUG?.trim() ?? '';
  const email = process.env.ADMIN_EMAIL?.trim() ?? '';
  const password = process.env.ADMIN_PASSWORD ?? '';
  const sessionSecret = process.env.ADMIN_SESSION_SECRET?.trim() ?? '';
  return { slug, email, password, sessionSecret };
}

export function isValidPortalSlug(candidate: string): boolean {
  const env = getAdminEnv();
  if (!envIsStrong(env)) return false;
  return safeEqual(candidate, env.slug);
}

export function verifyAdminCredentials(email: string, password: string): boolean {
  const env = getAdminEnv();
  if (!env.email || !envIsStrong(env)) return false;
  // Evaluate both comparisons (no short-circuit) so timing doesn't reveal which field was wrong.
  const emailOk = safeEqual(email.trim().toLowerCase(), env.email.toLowerCase());
  const passOk = safeEqual(password, env.password);
  return emailOk && passOk;
}

// Binding the HMAC key to email + password ensures changing credentials in Vercel
// immediately invalidates all previously issued session cookies.
function deriveSigningKey(): string {
  const { sessionSecret, email, password } = getAdminEnv();
  return crypto
    .createHash('sha256')
    .update(`${sessionSecret}::${email.toLowerCase()}::${password}`)
    .digest('hex');
}

export function createAdminSessionToken(email: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ email, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', deriveSigningKey()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined): { email: string } | null {
  if (!token) return null;
  const env = getAdminEnv();
  if (!env.email || !envIsStrong(env)) return null;

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', deriveSigningKey()).update(payload).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      email?: string;
      exp?: number;
    };
    if (!parsed.email || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { email: parsed.email };
  } catch {
    return null;
  }
}

export async function getAuthenticatedAdmin(): Promise<{ email: string } | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifyAdminSessionToken(token);
}
