import { NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase/server';
import { sendOrderTelegramNotification } from '@/lib/telegram';

interface OrderItemInput {
  product_id: string;
  name?: string;
  price?: number;
  quantity: number;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      customer_name?: string;
      phone?: string;
      city?: string;
      notes?: string;
      items?: OrderItemInput[];
    };

    const customerName = body.customer_name?.trim() ?? '';
    const phone = body.phone?.trim() ?? '';
    const city = body.city?.trim() ?? '';
    const notes = body.notes?.trim() ?? '';
    const items = Array.isArray(body.items) ? body.items : [];

    if (!customerName || !phone || !city || items.length === 0) {
      return NextResponse.json({ error: 'يرجى تعبئة جميع الحقول المطلوبة وإضافة أصناف للسلة' }, { status: 400 });
    }

    const supabase = await createServerSupabase();
    const rpcItems = items.map((i) => ({
      product_id: i.product_id,
      quantity: i.quantity,
    }));

    const { data, error } = await supabase.rpc('create_order_atomic', {
      p_customer_name: customerName,
      p_phone: phone,
      p_city: city,
      p_notes: notes,
      p_items: rpcItems,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Send instant free Telegram notification to the store owner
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
        name: i.name || 'صنف زراعي',
        quantity: i.quantity,
        price: Number(i.price || 0),
      })),
    });

    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'حدث خطأ أثناء إرسال الطلب' },
      { status: 500 }
    );
  }
}
