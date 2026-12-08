import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { assertSameOrigin, isUuid } from '@/lib/security';
import { createAdminSupabase } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get('session_id');
  const supabase = createAdminSupabase();

  if (sessionId) {
    if (!isUuid(sessionId)) {
      return NextResponse.json({ error: 'معرّف المحادثة غير صالح' }, { status: 400 });
    }
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });
    if (error) return NextResponse.json({ error: 'خطأ في الخادم' }, { status: 500 });

    await supabase.from('chat_sessions').update({ unread_by_admin: 0 }).eq('id', sessionId);
    return NextResponse.json({ messages: data });
  }

  const { data, error } = await supabase
    .from('chat_sessions')
    .select('*')
    .order('last_message_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'خطأ في الخادم' }, { status: 500 });
  return NextResponse.json({ chats: data });
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { session_id, body } = await request.json();
  if (!isUuid(session_id) || typeof body !== 'string' || !body.trim() || body.length > 2000) {
    return NextResponse.json({ error: 'بيانات الرسالة غير صالحة' }, { status: 400 });
  }

  const supabase = createAdminSupabase();
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({ session_id, sender: 'admin', body: body.trim() })
    .select()
    .single();
  if (error) return NextResponse.json({ error: 'تعذر تنفيذ العملية' }, { status: 400 });

  await supabase
    .from('chat_sessions')
    .update({ last_message_at: new Date().toISOString(), unread_by_admin: 0 })
    .eq('id', session_id);

  return NextResponse.json({ message: data });
}
