import type { SupabaseClient } from '@supabase/supabase-js';

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip')?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

export function isSecureRequest(request: Request): boolean {
  return (
    request.url.startsWith('https://') ||
    request.headers.get('x-forwarded-proto') === 'https' ||
    process.env.NODE_ENV === 'production'
  );
}

// Defense-in-depth CSRF check on top of SameSite=Strict cookies
export function assertSameOrigin(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!origin || !host) {
    // Allow same-origin non-browser server calls only if sec-fetch-site wasn't cross-site
    return !origin;
  }

  try {
    const originHost = new URL(origin).host.toLowerCase();
    return originHost === host.toLowerCase();
  } catch {
    return false;
  }
}

export function getAllowedSupabaseOrigin(): string | null {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

// Fail-Closed IP rate limiter using Supabase `rate_limit_hits` (service_role only)
export async function checkIpRateLimit(
  supabase: SupabaseClient,
  scope: 'orders' | 'chat_start',
  ip: string,
  maxHits: number,
  windowMinutes: number
): Promise<{ allowed: boolean; status: number; error?: string }> {
  const since = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();

  const { count, error } = await supabase
    .from('rate_limit_hits')
    .select('id', { count: 'exact', head: true })
    .eq('scope', scope)
    .eq('ip', ip)
    .gte('created_at', since);

  if (error) {
    // Fail-Closed: never silently bypass rate limits if DB check fails
    return {
      allowed: false,
      status: 503,
      error: 'الخدمة غير متاحة مؤقتاً، حاول بعد قليل',
    };
  }

  if ((count ?? 0) >= maxHits) {
    return {
      allowed: false,
      status: 429,
      error: 'تم تجاوز الحد المسموح من المحاولات، حاول مرة أخرى لاحقاً',
    };
  }

  const { error: insertErr } = await supabase.from('rate_limit_hits').insert({ scope, ip });
  if (insertErr) {
    return {
      allowed: false,
      status: 503,
      error: 'تعذر تسجيل الطلب مؤقتاً، حاول بعد قليل',
    };
  }

  // Opportunistic cleanup (~5% of requests) so the table never grows unboundedly
  if (Math.random() < 0.05) {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await supabase.from('rate_limit_hits').delete().lt('created_at', cutoff);
  }

  return { allowed: true, status: 200 };
}
