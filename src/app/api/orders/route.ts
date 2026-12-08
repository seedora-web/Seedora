import { NextResponse } from 'next/server';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { checkIpRateLimit, getClientIp, isUuid } from '@/lib/security';
import { sendOrderTelegramNotification } from '@/lib/telegram';

const MAX_ITEMS = 50;
const MAX_QTY = 1000;

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;

    const customerName = typeof body.customer_name === 'string' ? body.customer_name.trim() : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const city = typeof body.city === 'string' ? body.city.trim() : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (!customerName || !phone || !city || rawItems.length === 0) {
      return NextResponse.json({ error: 'يرجى تعبئة جميع الحقول المطلوبة وإضافة أصناف للسلة' }, { status: 400 });
    }
    if (
      customerName.length > 100 ||
      city.length > 100 ||
      notes.length > 1000 ||
      !/^[0-9+\-\s()]{9,20}$/.test(phone) ||
      rawItems.length > MAX_ITEMS
    ) {
      return NextResponse.json({ error: 'بيانات الطلب غير صالحة' }, { status: 400 });
    }

    // Validate + merge duplicate lines (never trust client name/price)
    const merged = new Map<string, number>();
    for (const it of rawItems as Array<Record<string, unknown>>) {
      const id = typeof it?.product_id === 'string' ? it.product_id : '';
      const qty = Number(it?.quantity);
      if (!isUuid(id) || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
        return NextResponse.json({ error: 'بيانات الأصناف غير صالحة' }, { status: 400 });
      }
      const nextQty = (merged.get(id) ?? 0) + qty;
      if (nextQty > MAX_QTY) {
        return NextResponse.json({ error: 'الكمية المطلوبة تتجاوز الحد المسموح' }, { status: 400 });
      }
      merged.set(id, nextQty);
    }
    const items = [...merged.entries()].map(([product_id, quantity]) => ({ product_id, quantity }));

    const supabase = createAdminSupabase();
    const ip = getClientIp(request);
    const limit = await checkIpRateLimit(supabase, 'orders', ip, 5, 60);
    if (!limit.allowed) {
      return NextResponse.json({ error: limit.error }, { status: limit.status });
    }

    const { data, error } = await supabase.rpc('create_order_atomic', {
      p_customer_name: customerName,
      p_phone: phone,
      p_city: city,
      p_notes: notes,
      p_items: items,
    });

    if (error) {
      const safe = error.code === 'P0001' ? error.message : 'تعذر إتمام الطلب، حاول مرة أخرى';
      return NextResponse.json({ error: safe }, { status: 400 });
    }

    // Names/prices for the Telegram message come strictly from the DB
    const { data: prods } = await supabase
      .from('products')
      .select('id, name, price')
      .in('id', items.map((i) => i.product_id));
    const byId = new Map((prods ?? []).map((p) => [p.id as string, p]));

    await sendOrderTelegramNotification({
      orderCode: String(data.order_code),
      customerName,
      phone,
      city,
      notes,
      subtotal: Number(data.subtotal),
      deliveryFee: Number(data.delivery_fee),
      total: Number(data.total),
      items: items.map((i) => ({
        name: byId.get(i.product_id)?.name ?? 'صنف زراعي',
        quantity: i.quantity,
        price: Number(byId.get(i.product_id)?.price ?? 0),
      })),
    });

    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'حدث خطأ أثناء إرسال الطلب' }, { status: 500 });
  }
}
