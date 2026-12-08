interface TelegramOrderItem {
  name: string;
  quantity: number;
  price: number;
}

interface TelegramOrderPayload {
  orderCode: string;
  customerName: string;
  phone: string;
  regionLabel: string;
  city: string;
  notes: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  items: TelegramOrderItem[];
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function sendOrderTelegramNotification(order: TelegramOrderPayload): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();

  if (!token || !chatId) {
    return;
  }

  const itemsText = order.items
    .map(
      (it, idx) =>
        `${idx + 1}. ${escapeHtml(it.name)} × <b>${it.quantity}</b> — ${(it.price * it.quantity).toLocaleString('en-US')} ₪`
    )
    .join('\n');

  const cleanDigits = order.phone.replace(/\D/g, '');
  const waPhone = cleanDigits.startsWith('0') ? `972${cleanDigits.slice(1)}` : cleanDigits;

  const lines = [
    `🌿 <b>طلب جديد في متجر Seedora</b>`,
    `━━━━━━━━━━━━━━━`,
    `🧾 <b>رقم الطلب:</b> <code>${escapeHtml(order.orderCode)}</code>`,
    `👤 <b>العميل:</b> ${escapeHtml(order.customerName)}`,
    `📞 <b>الهاتف:</b> <code>${escapeHtml(order.phone)}</code>`,
    `💬 <a href="https://wa.me/${waPhone}">مراسلة العميل على واتساب</a>`,
    `🗺️ <b>المنطقة:</b> ${escapeHtml(order.regionLabel)}`,
    `📍 <b>العنوان:</b> ${escapeHtml(order.city)}`,
  ];

  if (order.notes) {
    lines.push(`📝 <b>ملاحظات:</b> ${escapeHtml(order.notes)}`);
  }

  lines.push(
    `━━━━━━━━━━━━━━━`,
    `🛒 <b>الأصناف المطلوبة:</b>`,
    itemsText,
    `━━━━━━━━━━━━━━━`,
    `🚚 <b>التوصيل:</b> ${order.deliveryFee === 0 ? 'مجاني' : `${order.deliveryFee} ₪`}`,
    `💰 <b>الإجمالي النهائي:</b> <b>${order.total.toLocaleString('en-US')} ₪</b>`
  );

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join('\n'),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
  } catch (err) {
    console.error('Telegram notification failed:', err);
  }
}
