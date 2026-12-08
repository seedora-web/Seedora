import { NextResponse } from 'next/server';
import { getAuthenticatedAdmin } from '@/lib/admin-auth';
import { assertSameOrigin, getAllowedSupabaseOrigin, isUuid } from '@/lib/security';
import { createAdminSupabase } from '@/lib/supabase/admin';

const CATEGORIES = ['tools', 'seeds', 'fertilizers', 'pesticides'];

function isAllowedImageUrl(u: string): boolean {
  if (u.length > 500) return false;
  if (u.startsWith('/images/') && !u.includes('..')) return true;
  const supaOrigin = getAllowedSupabaseOrigin();
  if (supaOrigin) {
    return u.startsWith(`${supaOrigin}/storage/v1/object/public/product-images/`);
  }
  return /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/product-images\//i.test(u);
}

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
      if (!isAllowedImageUrl(u)) throw new Error('رابط الصورة غير مسموح');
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
    if (input.is_pinned !== undefined) out.is_pinned = Boolean(input.is_pinned);
    if (input.pin_order !== undefined) {
      const n = Number(input.pin_order);
      if (!Number.isInteger(n) || n < 0 || n > 100_000) throw new Error('ترتيب غير صالح');
      out.pin_order = n;
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'بيانات غير صالحة' };
  }
  if (!partial && (!out.sku || !out.name || !out.category || out.price === undefined)) {
    return { error: 'الحقول الأساسية مطلوبة (sku, name, category, price)' };
  }
  if (partial && Object.keys(out).length === 0) {
    return { error: 'لا توجد بيانات للتحديث' };
  }
  return { data: out };
}

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = createAdminSupabase();
  const { data, error } = await supabase
    .from('products')
    .select('*')
    .order('is_pinned', { ascending: false })
    .order('pin_order', { ascending: true })
    .order('created_at', { ascending: false });
  if (error) return NextResponse.json({ error: 'خطأ في الخادم' }, { status: 500 });
  return NextResponse.json({ products: data });
}

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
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
  if (!assertSameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, ...updates } = await request.json();
  if (!isUuid(id)) return NextResponse.json({ error: 'معرّف الصنف غير صالح' }, { status: 400 });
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

// Reorder pinned products via drag-and-drop
export async function PUT(request: Request) {
  if (!assertSameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = (await request.json()) as { ordered_ids?: unknown };
  const ids = Array.isArray(body.ordered_ids) ? body.ordered_ids : [];
  if (ids.length === 0 || ids.length > 200 || !ids.every((id) => isUuid(id))) {
    return NextResponse.json({ error: 'قائمة الترتيب غير صالحة' }, { status: 400 });
  }

  const supabase = createAdminSupabase();
  const now = new Date().toISOString();
  await Promise.all(
    (ids as string[]).map((id, idx) =>
      supabase
        .from('products')
        .update({ is_pinned: true, pin_order: idx, updated_at: now })
        .eq('id', id)
    )
  );
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  if (!assertSameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!isUuid(id)) return NextResponse.json({ error: 'معرّف الصنف غير صالح' }, { status: 400 });

  const supabase = createAdminSupabase();
  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) return NextResponse.json({ error: 'تعذر حذف الصنف' }, { status: 400 });
  return NextResponse.json({ ok: true });
}
