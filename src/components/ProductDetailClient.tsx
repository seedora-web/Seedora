'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  FileDown,
  MessageCircle,
  Pin,
  PlusCircle,
  Share2,
  ShieldAlert,
  ShoppingBag,
  X,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import {
  DELIVERY_REGIONS,
  formatDateTime,
  formatPrice,
  getCategoryLabel,
  getRegionFee,
  getRegionLabel,
} from '@/lib/constants';
import { trackMetaEvent } from '@/lib/meta-pixel';
import type { CartItem, DeliveryRegion, Product } from '@/types/database';

const CART_STORAGE_KEY = 'seedora_cart_v1';
const MIN_ORDER_AMOUNT = 50;

interface Props {
  product: Product;
  relatedProducts: Product[];
}

export default function ProductDetailClient({ product: initialProduct, relatedProducts }: Props) {
  const [product, setProduct] = useState<Product>(initialProduct);
  const [qty, setQty] = useState(1);
  const [cartCount, setCartCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  // Direct quick-order drawer state
  const [orderOpen, setOrderOpen] = useState(false);
  const [orderStep, setOrderStep] = useState<'checkout' | 'success'>('checkout');
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [region, setRegion] = useState<DeliveryRegion>('west_bank');
  const [city, setCity] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<{
    order_code: string;
    customer_name: string;
    phone: string;
    region_label: string;
    city: string;
    notes: string;
    subtotal: number;
    delivery_fee: number;
    total: number;
    created_at: string;
    items: { name: string; quantity: number; price: number }[];
  } | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3000);
  };

  useEffect(() => {
    trackMetaEvent('ViewContent', {
      content_ids: [product.sku],
      content_name: product.name,
      content_type: 'product',
      value: Number(product.price),
      currency: 'ILS',
    });
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as CartItem[];
        setCartCount(parsed.reduce((s, i) => s + (i.quantity || 0), 0));
      }
    } catch {
      // ignore
    }
  }, [product.sku, product.name, product.price]);

  const subtotal = Number(product.price) * qty;
  const belowMin = subtotal < MIN_ORDER_AMOUNT;
  const deliveryFee = getRegionFee(region);
  const total = subtotal + deliveryFee;

  const handleAddToSharedCart = () => {
    if (product.stock <= 0) return;
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      const list: CartItem[] = saved ? JSON.parse(saved) : [];
      const existing = list.find((i) => i.product.id === product.id);
      const nextQty = (existing ? existing.quantity : 0) + qty;
      if (nextQty > product.stock) {
        notify(`الكمية المتاحة من "${product.name}" هي ${product.stock} فقط`);
        return;
      }
      const updated = existing
        ? list.map((i) => (i.product.id === product.id ? { product, quantity: nextQty } : i))
        : [...list, { product, quantity: qty }];
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(updated));
      setCartCount(updated.reduce((s, i) => s + i.quantity, 0));
      trackMetaEvent('AddToCart', {
        content_ids: [product.sku],
        content_name: product.name,
        content_type: 'product',
        value: subtotal,
        currency: 'ILS',
      });
      notify(`تمت إضافة ${qty} × "${product.name}" إلى السلة`);
    } catch {
      notify('تعذر حفظ السلة');
    }
  };

  const handleOpenQuickOrder = () => {
    if (product.stock <= 0) return;
    if (belowMin) {
      const minUnits = Math.ceil(MIN_ORDER_AMOUNT / Math.max(1, Number(product.price)));
      if (minUnits <= product.stock) {
        setQty(minUnits);
        notify(`الحد الأدنى للطلب 50 ₪ — تم ضبط الكمية إلى ${minUnits}`);
      } else {
        handleAddToSharedCart();
        notify('الحد الأدنى للطلب 50 ₪ — أضفنا الصنف للسلة لتضيف أصنافاً أخرى من المتجر');
        return;
      }
    }
    trackMetaEvent('InitiateCheckout', {
      content_ids: [product.sku],
      value: Math.max(subtotal, MIN_ORDER_AMOUNT),
      currency: 'ILS',
    });
    setOrderStep('checkout');
    setCheckoutError(null);
    setOrderOpen(true);
  };

  const handleShare = async () => {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title: product.name, url });
        return;
      } catch {
        // user cancelled
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      notify('تم نسخ رابط المنتج للمشاركة');
    } catch {
      notify('انسخ الرابط من شريط العنوان');
    }
  };

  const handleDirectOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    if (subtotal < MIN_ORDER_AMOUNT) {
      setCheckoutError(`الحد الأدنى لإتمام الطلب هو ${MIN_ORDER_AMOUNT} شيكل.`);
      return;
    }
    if (!customerName.trim() || !phone.trim() || !city.trim()) {
      setCheckoutError('يرجى تعبئة جميع الحقول الإجبارية.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 9) {
      setCheckoutError('يرجى إدخال رقم هاتف صحيح (9 أرقام على الأقل).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: customerName.trim(),
          phone: phone.trim(),
          region,
          city: city.trim(),
          notes: notes.trim(),
          items: [{ product_id: product.id, quantity: qty }],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إتمام الطلب');

      setProduct((p) => ({ ...p, stock: Math.max(0, p.stock - qty) }));
      setCreatedOrder({
        order_code: String(data.order_code),
        customer_name: String(data.customer_name || customerName.trim()),
        phone: String(data.phone || phone.trim()),
        region_label: String(data.region_label || getRegionLabel(region)),
        city: String(data.city || city.trim()),
        notes: String(data.notes || notes.trim()),
        subtotal: Number(data.subtotal),
        delivery_fee: Number(data.delivery_fee),
        total: Number(data.total),
        created_at: String(data.created_at || new Date().toISOString()),
        items: Array.isArray(data.items)
          ? data.items
          : [{ name: product.name, quantity: qty, price: Number(product.price) }],
      });
      trackMetaEvent('Purchase', {
        content_ids: [product.sku],
        content_type: 'product',
        value: Number(data.total),
        currency: 'ILS',
      });
      setOrderStep('success');
      notify(`تم تأكيد الطلب ${data.order_code} بنجاح`);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'حدث خطأ أثناء إرسال الطلب');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveInvoicePdf = () => {
    if (!createdOrder) return;
    const esc = (s: string) =>
      String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const rows = createdOrder.items
      .map(
        (it, i) => `
        <tr>
          <td>${i + 1}</td>
          <td>${esc(it.name)}</td>
          <td>${it.quantity}</td>
          <td>${Number(it.price).toLocaleString('en-US')} ₪</td>
          <td><strong>${Number(it.price * it.quantity).toLocaleString('en-US')} ₪</strong></td>
        </tr>`
      )
      .join('');
    const origin = window.location.origin;
    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>فاتورة Seedora - ${esc(createdOrder.order_code)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4; margin: 16mm; }
    body { font-family: 'Cairo', sans-serif; color: #0f241b; margin: 0; padding: 24px; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #034f33; padding-bottom: 16px; margin-bottom: 20px; }
    .logo-box { background: #034f33; padding: 10px 18px; border-radius: 12px; }
    .logo-box img { height: 42px; display: block; }
    .title h1 { margin: 0; font-size: 22px; color: #034f33; }
    .title p { margin: 4px 0 0; font-size: 13px; color: #52665d; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #f3f9f6; border: 1px solid #d7e9df; border-radius: 12px; padding: 14px 18px; margin-bottom: 22px; font-size: 13px; }
    .meta div strong { color: #034f33; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
    th { background: #034f33; color: #fae5be; padding: 10px 12px; text-align: right; }
    td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; }
    .totals { max-width: 300px; margin-right: auto; background: #fdf7eb; border: 1px solid #f0cf92; border-radius: 12px; padding: 14px 18px; font-size: 14px; }
    .totals .row { display: flex; justify-content: space-between; margin-bottom: 6px; }
    .totals .grand { border-top: 2px solid #034f33; padding-top: 8px; margin-top: 8px; font-size: 17px; font-weight: 800; color: #034f33; }
    .footer { margin-top: 30px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="logo-box"><img src="${origin}/seedora-logo.png" alt="Seedora" /></div>
    <div class="title">
      <h1>فاتورة طلب شراء</h1>
      <p>رقم الفاتورة: <strong>${esc(createdOrder.order_code)}</strong></p>
      <p>التاريخ: ${esc(formatDateTime(createdOrder.created_at))}</p>
    </div>
  </div>
  <div class="meta">
    <div><strong>اسم العميل:</strong> ${esc(createdOrder.customer_name)}</div>
    <div><strong>رقم الهاتف:</strong> <span dir="ltr">${esc(createdOrder.phone)}</span></div>
    <div><strong>منطقة التوصيل:</strong> ${esc(createdOrder.region_label)}</div>
    <div><strong>المدينة والعنوان:</strong> ${esc(createdOrder.city)}</div>
    ${createdOrder.notes ? `<div style="grid-column: span 2;"><strong>ملاحظات:</strong> ${esc(createdOrder.notes)}</div>` : ''}
  </div>
  <table>
    <thead><tr><th>#</th><th>الصنف</th><th>الكمية</th><th>سعر الوحدة</th><th>المجموع</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="totals">
    <div class="row"><span>المجموع الفرعي:</span><span>${Number(createdOrder.subtotal).toLocaleString('en-US')} ₪</span></div>
    <div class="row"><span>رسوم التوصيل (${esc(createdOrder.region_label)}):</span><span>${Number(createdOrder.delivery_fee).toLocaleString('en-US')} ₪</span></div>
    <div class="row grand"><span>الإجمالي النهائي:</span><span>${Number(createdOrder.total).toLocaleString('en-US')} ₪</span></div>
  </div>
  <div class="footer">متجر Seedora للمستلزمات الزراعية — seedora-ps.com — واتساب: +972 59-841-0032</div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 350); };</script>
</body>
</html>`;
    const win = window.open('', '_blank', 'width=850,height=900');
    if (!win) {
      notify('يرجى السماح بفتح النوافذ المنبثقة لحفظ الفاتورة كـ PDF');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  return (
    <>
      <Navbar cartCount={cartCount} />

      {toast && (
        <div className="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md text-center px-4 py-3 rounded-xl bg-seedora-900 text-seedora-cream border border-seedora-cream/40 shadow-xl text-xs sm:text-sm font-bold">
          {toast}
        </div>
      )}

      <main className="flex-1 w-full max-w-5xl mx-auto px-3 sm:px-6 pt-4 pb-10 md:py-8 space-y-8">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-seedora-900 hover:underline">
            <ArrowRight className="w-4 h-4" />
            <span>العودة لجميع الأصناف</span>
          </Link>
          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-seedora-900/40 text-xs font-bold text-slate-700"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>مشاركة الرابط</span>
          </button>
        </div>

        {/* PRODUCT CARD */}
        <section className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 md:grid-cols-2">
          <div className="relative aspect-[4/3] md:aspect-auto bg-slate-100">
            <img
              src={product.image_url || '/images/tools.jpg'}
              alt={product.name}
              className="w-full h-full object-cover"
            />
            <span className="absolute top-3 right-3 px-3 py-1 rounded-xl bg-seedora-950/85 text-seedora-cream text-xs font-bold">
              {getCategoryLabel(product.category)}
            </span>
            {product.is_pinned && (
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-xl bg-amber-400 text-seedora-950 text-xs font-extrabold flex items-center gap-1">
                <Pin className="w-3.5 h-3.5" /> مميز
              </span>
            )}
          </div>

          <div className="p-5 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 font-semibold">{product.unit} • {product.sku}</span>
                {product.stock > 0 ? (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                    متوفر ({product.stock})
                  </span>
                ) : (
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold">
                    نفد من المخزون
                  </span>
                )}
              </div>

              <h1 className="text-xl sm:text-2xl font-extrabold text-seedora-950 leading-snug">
                {product.name}
              </h1>

              <div className="text-2xl sm:text-3xl font-extrabold text-seedora-900">
                {formatPrice(product.price)}
              </div>

              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                {product.description}
              </p>

              {product.safety_note && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex gap-2">
                  <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0" />
                  <div>
                    <strong>إرشادات السلامة:</strong> {product.safety_note}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-100">
              {/* Quantity selector */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">الكمية المطلوبة:</span>
                <div className="flex items-center gap-2 bg-slate-100 rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="w-9 h-9 rounded-lg bg-white font-bold shadow-sm"
                  >
                    -
                  </button>
                  <span className="w-8 text-center font-extrabold text-sm">{qty}</span>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(Math.max(1, product.stock), q + 1))}
                    className="w-9 h-9 rounded-lg bg-white font-bold shadow-sm"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Direct Buy Now CTA (Best for Meta Ads conversions!) */}
              <button
                type="button"
                disabled={product.stock <= 0}
                onClick={handleOpenQuickOrder}
                className="w-full py-3.5 rounded-xl bg-seedora-900 hover:bg-seedora-800 disabled:bg-slate-200 disabled:text-slate-400 text-seedora-cream font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-md transition-colors"
              >
                <ShoppingBag className="w-5 h-5" />
                <span>اطلب الآن ({formatPrice(subtotal)})</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={product.stock <= 0}
                  onClick={handleAddToSharedCart}
                  className="py-3 rounded-xl border-2 border-seedora-900/20 hover:border-seedora-900 text-seedora-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>أضف للسلة</span>
                </button>
                <Link
                  href="/contact"
                  className="py-3 rounded-xl bg-seedora-50 hover:bg-seedora-100 text-seedora-900 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>استفسر عن الصنف</span>
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* RELATED PRODUCTS */}
        {relatedProducts.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold text-seedora-950">أصناف مشابهة من نفس القسم</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
              {relatedProducts.map((rp) => (
                <Link
                  key={rp.id}
                  href={`/product/${encodeURIComponent(rp.sku)}`}
                  className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-md transition-shadow flex flex-col"
                >
                  <div className="aspect-[4/3] bg-slate-100">
                    <img src={rp.image_url || '/images/tools.jpg'} alt={rp.name} className="w-full h-full object-cover" />
                  </div>
                  <div className="p-3 space-y-1">
                    <div className="font-bold text-xs sm:text-sm text-seedora-950 line-clamp-2">{rp.name}</div>
                    <div className="font-extrabold text-sm text-seedora-900">{formatPrice(rp.price)}</div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer />

      {/* DIRECT CHECKOUT DRAWER */}
      {orderOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex justify-end"
          onClick={() => setOrderOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white h-[100dvh] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-seedora-900 text-white flex items-center justify-between shrink-0">
              <h2 className="font-extrabold text-base sm:text-lg">إتمام الطلب المباشر</h2>
              <button type="button" onClick={() => setOrderOpen(false)} className="p-2 rounded-lg hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto brand-scroll p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              {orderStep === 'success' && createdOrder ? (
                <div className="py-2 space-y-4">
                  <div className="text-center space-y-1.5">
                    <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-seedora-900 flex items-center justify-center">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <h3 className="text-lg font-extrabold text-seedora-950">تم استلام طلبك بنجاح!</h3>
                    <p className="text-xs text-slate-500">فاتورة طلبك جاهزة ويمكنك حفظها بصيغة PDF</p>
                  </div>
                  <div className="rounded-2xl border border-seedora-900/20 bg-white overflow-hidden shadow-sm text-xs">
                    <div className="bg-seedora-900 text-seedora-cream px-4 py-3 flex items-center justify-between">
                      <span className="font-extrabold">فاتورة Seedora</span>
                      <span className="font-mono font-bold" dir="ltr">{createdOrder.order_code}</span>
                    </div>
                    <div className="p-3.5 space-y-2">
                      <div className="bg-seedora-50 rounded-xl p-2.5 space-y-1">
                        <div className="flex justify-between"><span className="text-slate-500">العميل:</span><strong>{createdOrder.customer_name}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500">الهاتف:</span><strong dir="ltr">{createdOrder.phone}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500">المنطقة:</span><strong>{createdOrder.region_label}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500">العنوان:</span><strong>{createdOrder.city}</strong></div>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {createdOrder.items.map((it, idx) => (
                          <div key={idx} className="py-1.5 flex justify-between gap-2">
                            <span>{it.name} × {it.quantity}</span>
                            <strong>{formatPrice(it.price * it.quantity)}</strong>
                          </div>
                        ))}
                      </div>
                      <div className="pt-2 border-t space-y-1">
                        <div className="flex justify-between"><span>المجموع الفرعي:</span><span>{formatPrice(createdOrder.subtotal)}</span></div>
                        <div className="flex justify-between"><span>التوصيل ({createdOrder.region_label}):</span><span>{formatPrice(createdOrder.delivery_fee)}</span></div>
                        <div className="flex justify-between text-sm font-extrabold text-seedora-950 pt-1 border-t">
                          <span>الإجمالي النهائي:</span><span>{formatPrice(createdOrder.total)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveInvoicePdf}
                    className="w-full py-3.5 rounded-xl bg-seedora-900 hover:bg-seedora-800 text-seedora-cream font-extrabold text-sm flex items-center justify-center gap-2"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>حفظ الفاتورة بصيغة PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderOpen(false)}
                    className="w-full py-3 rounded-xl border border-slate-200 text-slate-700 font-bold text-sm"
                  >
                    إغلاق
                  </button>
                </div>
              ) : (
                <form onSubmit={handleDirectOrderSubmit} className="space-y-3.5">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                    <img src={product.image_url} alt={product.name} className="w-12 h-12 rounded-lg object-cover shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-xs text-seedora-950 truncate">{product.name}</div>
                      <div className="text-xs text-slate-500">الكمية: {qty} × {formatPrice(product.price)}</div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">الاسم الكامل *</label>
                    <input type="text" required value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-base sm:text-sm outline-none focus:border-seedora-900" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف *</label>
                    <input type="tel" required dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="059XXXXXXX" className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-base sm:text-sm text-right outline-none focus:border-seedora-900" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">منطقة التوصيل *</label>
                    <select
                      required
                      value={region}
                      onChange={(e) => setRegion(e.target.value as DeliveryRegion)}
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 bg-white text-base sm:text-sm font-bold text-seedora-950 outline-none focus:border-seedora-900"
                    >
                      {DELIVERY_REGIONS.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.label} — رسوم التوصيل {r.fee} ₪
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المدينة والعنوان التفصيلي *</label>
                    <input type="text" required value={city} onChange={(e) => setCity(e.target.value)} placeholder="مثال: الخليل - دوار المنارة" className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-base sm:text-sm outline-none focus:border-seedora-900" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات (اختياري)</label>
                    <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm outline-none" />
                  </div>
                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">{checkoutError}</div>
                  )}
                  <div className="bg-seedora-50 p-3.5 rounded-xl border border-seedora-100 text-sm space-y-1">
                    <div className="flex justify-between"><span>المجموع الفرعي:</span><span>{formatPrice(subtotal)}</span></div>
                    <div className="flex justify-between"><span>التوصيل ({getRegionLabel(region)}):</span><strong>{formatPrice(deliveryFee)}</strong></div>
                    <div className="flex justify-between font-extrabold text-seedora-950 pt-1 border-t border-seedora-100">
                      <span>الإجمالي:</span><span>{formatPrice(total)}</span>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3.5 rounded-xl bg-seedora-900 hover:bg-seedora-800 disabled:opacity-60 text-seedora-cream font-extrabold text-sm"
                  >
                    {submitting ? 'جاري تأكيد الطلب...' : 'تأكيد وإرسال الطلب'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
