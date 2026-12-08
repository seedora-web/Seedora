import { NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  isValidPortalSlug,
  verifyAdminCredentials,
} from '@/lib/admin-auth';
import { assertSameOrigin, getClientIp, isSecureRequest } from '@/lib/security';
import { createAdminSupabase } from '@/lib/supabase/admin';

const MAX_FAILS = 5;
const WINDOW_MINUTES = 15;

export async function POST(request: Request) {
  try {
    if (!assertSameOrigin(request)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const ip = getClientIp(request);
    const supabase = createAdminSupabase();
    const since = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();

    // ---- Brute-force protection BEFORE slug check (Fail-Closed!) ----
    const { count, error: countErr } = await supabase
      .from('admin_login_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('ip', ip)
      .gte('created_at', since);

    if (countErr) {
      return NextResponse.json(
        { error: 'خدمة تسجيل الدخول غير متاحة مؤقتاً، تأكد من تشغيل security_hardening.sql' },
        { status: 503 }
      );
    }

    if ((count ?? 0) >= MAX_FAILS) {
      return NextResponse.json(
        { error: 'محاولات كثيرة. حاول مرة أخرى بعد 15 دقيقة.' },
        { status: 429, headers: { 'Retry-After': String(WINDOW_MINUTES * 60) } }
      );
    }

    const body = (await request.json()) as {
      secret?: string;
      email?: string;
      password?: string;
    };

    if (
      typeof body.secret !== 'string' ||
      typeof body.email !== 'string' ||
      typeof body.password !== 'string' ||
      body.email.length > 254 ||
      body.password.length > 200
    ) {
      await supabase.from('admin_login_attempts').insert({ ip });
      return NextResponse.json({ error: 'Not Found' }, { status: 404 });
    }

    if (!isValidPortalSlug(body.secret)) {
      await supabase.from('admin_login_attempts').insert({ ip });
      return NextResponse.json({ error: 'Not Found' }, { status: 404 });
    }

    if (!verifyAdminCredentials(body.email, body.password)) {
      await supabase.from('admin_login_attempts').insert({ ip });
      return NextResponse.json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' }, { status: 401 });
    }

    // Clear this IP's failed attempts + prune expired records (> 24h)
    const oldCutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await Promise.all([
      supabase.from('admin_login_attempts').delete().eq('ip', ip),
      supabase.from('admin_login_attempts').delete().lt('created_at', oldCutoff),
    ]);

    const token = createAdminSessionToken(body.email.trim());
    const response = NextResponse.json({ ok: true });
    response.cookies.set(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isSecureRequest(request),
      sameSite: 'strict',
      path: '/',
      maxAge: 60 * 60 * 12,
    });
    return response;
  } catch {
    return NextResponse.json({ error: 'تعذر تسجيل الدخول' }, { status: 400 });
  }
}
