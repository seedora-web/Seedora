import { NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { sendOrderTelegramNotification } from '@/lib/telegram';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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
      if (!UUID_RE.test(id) || !Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) {
        return NextResponse.json({ error: 'بيانات الأصناف غير صالحة' }, { status: 400 });
      }
      merged.set(id, (merged.get(id) ?? 0) + qty);
    }
    const items = [...merged.entries()].map(([product_id, quantity]) => ({ product_id, quantity }));

    const supabase = await createServerSupabase();
    const { data, error } = await supabase.rpc('create_order_atomic', {
      p_customer_name: customerName,
      p_phone: phone,
      p_city: city,
      p_notes: notes,
      p_items: items,
    });

    if (error) {
      // 'P0001' = our own RAISE EXCEPTION (safe, user-facing Arabic text). Anything else stays generic.
      const safe = error.code === 'P0001' ? error.message : 'تعذر إتمام الطلب، حاول مرة أخرى';
      return NextResponse.json({ error: safe }, { status: 400 });
    }

    // Names/prices for the Telegram message come from the DB, not from the browser.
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
