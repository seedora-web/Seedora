import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const ADMIN_COOKIE_NAME = 'seedora_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getAdminEnv() {
  const slug = process.env.ADMIN_PORTAL_SLUG?.trim() ?? '';
  const email = process.env.ADMIN_EMAIL?.trim() ?? '';
  const password = process.env.ADMIN_PASSWORD ?? '';
  const sessionSecret = process.env.ADMIN_SESSION_SECRET?.trim() ?? '';
  return { slug, email, password, sessionSecret };
}

export function isValidPortalSlug(candidate: string): boolean {
  const { slug } = getAdminEnv();
  if (!slug || slug.length < 12) return false;
  return safeEqual(candidate, slug);
}

export function verifyAdminCredentials(email: string, password: string): boolean {
  const env = getAdminEnv();
  if (!env.email || !env.password || !env.sessionSecret) return false;
  return safeEqual(email.trim().toLowerCase(), env.email.toLowerCase()) && safeEqual(password, env.password);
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
  if (!env.sessionSecret || !env.email || !env.password) return null;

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
