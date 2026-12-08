import { NextResponse } from 'next/server';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { checkIpRateLimit, getClientIp } from '@/lib/security';

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const firstName = typeof body.first_name === 'string' ? body.first_name.trim() : '';
    const lastName = typeof body.last_name === 'string' ? body.last_name.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const topic = typeof body.topic === 'string' ? body.topic.trim() : 'استفسار عام';

    if (!firstName || !lastName || !phone) {
      return NextResponse.json({ error: 'الاسم الأول، اسم العائلة، ورقم الهاتف حقول إجبارية' }, { status: 400 });
    }
    if (
      firstName.length > 60 ||
      lastName.length > 60 ||
      topic.length > 100 ||
      !/^[0-9+\-\s()]{9,20}$/.test(phone)
    ) {
      return NextResponse.json({ error: 'بيانات التواصل غير صالحة' }, { status: 400 });
    }

    const supabase = createAdminSupabase();
    const ip = getClientIp(request);
    const limit = await checkIpRateLimit(supabase, 'chat_start', ip, 5, 60);
    if (!limit.allowed) {
      return NextResponse.json({ error: limit.error }, { status: limit.status });
    }

    const { data, error } = await supabase.rpc('start_chat_session', {
      p_first_name: firstName,
      p_last_name: lastName,
      p_phone: phone,
      p_topic: topic || 'استفسار عام',
    });

    if (error) {
      const safe = error.code === 'P0001' ? error.message : 'تعذر بدء الدردشة، حاول مرة أخرى';
      return NextResponse.json({ error: safe }, { status: 400 });
    }

    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'تعذر بدء الدردشة' }, { status: 500 });
  }
}
