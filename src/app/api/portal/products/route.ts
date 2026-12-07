import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { createAdminSupabase } from '@/lib/supabase/admin';

const CATEGORIES = ['tools', 'seeds', 'fertilizers', 'pesticides'];

// Allow-list + validate: never pass the raw request body to the database.
function sanitizeProduct(input: Record<string, unknown>, partial: boolean): { data?: Record<string, unknown>; error?: string } {
  const out: Record<string, unknown> = {};
  const str = (k: string, max: number) => {
    if (input[k] === undefined) return;
    if (typeof input[k] !== 'string' || (input[k] as string).length > max) throw new Error(`حقل غير صالح: ${k}`);
    out[k] = (input[k] as string).trim();
  };
  try {
    str('sku', 50); str('name', 200); str('unit', 50); str('description', 3000); str('safety_note', 2000);
    if (input.image_url !== undefined) {
      const u = String(input.image_url);
      if (u.length > 500 || !(u.startsWith('/images/') || /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\//i.test(u))) {
        throw new Error('رابط الصورة غير مسموح');
      }
      out.image_url = u;
    }
    if (input.category !== undefined) {
      if (!CATEGORIES.includes(String(input.category))) throw new Error('تصنيف غير صالح');
      out.category = input.category;
    }
    if (input.price !== undefined) {
      const n = Number(input.price);
      if (!Number.isFinite(n) || n < 0 || n > 1_000_000) throw new Error('سعر غير صالح');
      out.price = n;
    }
    if (input.stock !== undefined) {
      const n = Number(input.stock);
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000) throw new Error('مخزون غير صالح');
      out.stock = n;
    }
    if (input.is_active !== undefined) out.is_active = Boolean(input.is_active);
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'بيانات غير صالحة' };
  }
  if (!partial && (!out.sku || !out.name || !out.category || out.price === undefined)) {
    return { error: 'الحقول الأساسية مطلوبة (sku, name, category, price)' };
  }
  return { data: out };
}

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = createAdminSupabase();
  const { data, error } = await supabase.from('products').select('*').order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'خطأ في الخادم' }, { status: 500 });
  return NextResponse.json({ products: data });
}

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const payload = await request.json();
  const clean = sanitizeProduct(payload ?? {}, false);
  if (clean.error) return NextResponse.json({ error: clean.error }, { status: 400 });
  const supabase = createAdminSupabase();
  const { data, error } = await supabase.from('products').insert(clean.data!).select().single();
  if (error) return NextResponse.json({ error: 'تعذر حفظ الصنف' }, { status: 400 });
  return NextResponse.json({ product: data });
}

export async function PATCH(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, ...updates } = await request.json();
  if (!id || typeof id !== 'string') return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  const clean = sanitizeProduct(updates ?? {}, true);
  if (clean.error) return NextResponse.json({ error: clean.error }, { status: 400 });

  const supabase = createAdminSupabase();
  const { data, error } = await supabase
    .from('products')
    .update({ ...clean.data!, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) return NextResponse.json({ error: 'تعذر تحديث الصنف' }, { status: 400 });
  return NextResponse.json({ product: data });
}

export async function DELETE(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const supabase = createAdminSupabase();
  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) return NextResponse.json({ error: 'تعذر حذف الصنف' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
