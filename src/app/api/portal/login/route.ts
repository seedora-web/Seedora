import { NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  createAdminSessionToken,
  isValidPortalSlug,
  verifyAdminCredentials,
} from '@/lib/admin-auth';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      secret?: string;
      email?: string;
      password?: string;
    };

    if (!body.secret || !isValidPortalSlug(body.secret)) {
      return NextResponse.json({ error: 'Not Found' }, { status: 404 });
    }

    if (!body.email || !body.password || !verifyAdminCredentials(body.email, body.password)) {
      return NextResponse.json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة' }, { status: 401 });
    }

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
