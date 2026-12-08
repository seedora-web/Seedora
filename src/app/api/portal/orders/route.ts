import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { assertSameOrigin, isUuid } from '@/lib/security';
import { createAdminSupabase } from '@/lib/supabase/admin';

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = createAdminSupabase();
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'خطأ في الخادم' }, { status: 500 });
  return NextResponse.json({ orders: data });
}

export async function PATCH(request: Request) {
  if (!assertSameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { order_id, status } = await request.json();
  if (!isUuid(order_id) || typeof status !== 'string') {
    return NextResponse.json({ error: 'بيانات الطلب غير صالحة' }, { status: 400 });
  }
  if (!['pending', 'confirmed', 'shipping', 'completed', 'cancelled'].includes(status)) {
    return NextResponse.json({ error: 'حالة غير صالحة' }, { status: 400 });
  }

  const supabase = createAdminSupabase();
  const { error } = await supabase.rpc('update_order_status_atomic', {
    p_order_id: order_id,
    p_new_status: status,
  });
  if (error) return NextResponse.json({ error: 'تعذر تنفيذ العملية' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
