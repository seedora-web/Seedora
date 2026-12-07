import { NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  isValidPortalSlug,
  verifyAdminCredentials,
} from '@/lib/admin-auth';
import { createAdminSupabase } from '@/lib/supabase/admin';

const MAX_FAILS = 5;
const WINDOW_MINUTES = 15;

function clientIp(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

export async function POST(request: Request) {
  try {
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
      return NextResponse.json({ error: 'Not Found' }, { status: 404 });
    }

    if (!isValidPortalSlug(body.secret)) {
      return NextResponse.json({ error: 'Not Found' }, { status: 404 });
    }

    // ---- Brute-force protection (persisted in Supabase; Workers have no shared memory) ----
    const ip = clientIp(request);
    const supabase = createAdminSupabase();
    const since = new Date(Date.now() - WINDOW_MINUTES * 60 * 1000).toISOString();
    const { count } = await supabase
      .from('admin_login_attempts')
      .select('id', { count: 'exact', head: true })
      .eq('ip', ip)
      .gte('created_at', since);

    if ((count ?? 0) >= MAX_FAILS) {
      return NextResponse.json(
        { error: 'محاولات كثيرة. حاول مرة أخرى بعد 15 دقيقة.' },
        { status: 429, headers: { 'Retry-After': String(WINDOW_MINUTES * 60) } }
      );
    }

    if (!verifyAdminCredentials(body.email, body.password)) {
      await supabase.from('admin_login_attempts').insert({ ip });
      return NextResponse.json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' }, { status: 401 });
    }

    await supabase.from('admin_login_attempts').delete().eq('ip', ip);

    const token = createAdminSessionToken(body.email.trim());
    const response = NextResponse.json({ ok: true });
    response.cookies.set(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: 60 * 60 * 12,
    });
    return response;
  } catch {
    return NextResponse.json({ error: 'تعذر تسجيل الدخول' }, { status: 400 });
  }
}
