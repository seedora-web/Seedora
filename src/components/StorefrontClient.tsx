'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  FileDown,
  LayoutGrid,
  Leaf,
  MessageCircle,
  Pin,
  PlusCircle,
  Search,
  ShieldAlert,
  ShoppingBasket,
  ShoppingCart,
  Sprout,
  Wrench,
  X,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import { trackMetaEvent } from '@/lib/meta-pixel';
import Footer from '@/components/Footer';
import { CATEGORIES, DELIVERY_REGIONS, formatDateTime, formatPrice, getCategoryLabel, getRegionFee, getRegionLabel } from '@/lib/constants';
import type { CartItem, DeliveryRegion, Product, ProductCategory } from '@/types/database';

interface StorefrontClientProps {
  initialProducts: Product[];
  configError: string | null;
}


const CATEGORY_ICONS: Record<'all' | ProductCategory, typeof LayoutGrid> = {
  all: LayoutGrid,
  tools: Wrench,
  seeds: Sprout,
  fertilizers: Leaf,
  pesticides: ShieldAlert,
};

export default function StorefrontClient({ initialProducts, configError }: StorefrontClientProps) {
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [category, setCategory] = useState<'all' | ProductCategory>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'default' | 'price-asc' | 'price-desc' | 'stock-desc'>('default');
  const [cart, setCart] = useState<CartItem[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('seedora_cart_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as CartItem[];
        if (Array.isArray(parsed)) setCart(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('seedora_cart_v1', JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartStep, setCartStep] = useState<'items' | 'checkout' | 'success'>('items');
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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

  const MIN_ORDER_AMOUNT = 50;
  const cartCount = useMemo(() => cart.reduce((s, i) => s + i.quantity, 0), [cart]);
  const subtotal = useMemo(() => cart.reduce((s, i) => s + i.product.price * i.quantity, 0), [cart]);
  const belowMinOrder = subtotal < MIN_ORDER_AMOUNT;
  const remainingForMin = Math.max(0, MIN_ORDER_AMOUNT - subtotal);
  const deliveryFee = subtotal === 0 ? 0 : getRegionFee(region);
  const total = subtotal + deliveryFee;

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = products.filter((p) => p.is_active);
    if (category !== 'all') list = list.filter((p) => p.category === category);
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          getCategoryLabel(p.category).toLowerCase().includes(q)
      );
    }
    if (sort === 'price-asc') list = [...list].sort((a, b) => a.price - b.price);
    else if (sort === 'price-desc') list = [...list].sort((a, b) => b.price - a.price);
    else if (sort === 'stock-desc') list = [...list].sort((a, b) => b.stock - a.stock);
    else {
      list = [...list].sort((a, b) => {
        const pinDiff = Number(Boolean(b.is_pinned)) - Number(Boolean(a.is_pinned));
        if (pinDiff !== 0) return pinDiff;
        if (a.is_pinned && b.is_pinned) {
          return (a.pin_order ?? 0) - (b.pin_order ?? 0);
        }
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    }
    return list;
  }, [products, category, search, sort]);

  const getCartQty = (productId: string) => cart.find((c) => c.product.id === productId)?.quantity ?? 0;

  const addToCart = (product: Product) => {
    const current = getCartQty(product.id);
    if (product.stock <= 0 || current >= product.stock) {
      notify(`الكمية المتاحة من "${product.name}" هي ${product.stock} فقط`);
      return;
    }
    setCart((prev) => {
      const exists = prev.find((i) => i.product.id === product.id);
      if (exists) {
        return prev.map((i) => (i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i));
      }
      return [...prev, { product, quantity: 1 }];
    });
    trackMetaEvent('AddToCart', { content_ids: [product.sku], content_name: product.name, content_type: 'product', value: Number(product.price), currency: 'ILS' });
    notify(`تمت إضافة "${product.name}" إلى السلة`);
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const next = item.quantity + delta;
          if (next > item.product.stock) {
            notify(`الحد الأقصى المتوفر هو ${item.product.stock}`);
            return item;
          }
          return { ...item, quantity: next };
        })
        .filter((item) => item.quantity > 0)
    );
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);
    if (subtotal < MIN_ORDER_AMOUNT) {
      setCheckoutError(`الحد الأدنى لإتمام الطلب هو ${MIN_ORDER_AMOUNT} شيكل.`);
      return;
    }
    if (!customerName.trim() || !phone.trim() || !city.trim()) {
      setCheckoutError('يرجى تعبئة الاسم الكامل، رقم الهاتف، والمدينة.');
      return;
    }
    if (phone.replace(/\D/g, '').length < 9) {
      setCheckoutError('يرجى إدخال رقم هاتف صحيح (9 أرقام على الأقل).');
      return;
    }

    setSubmitting(true);
    try {
      const itemsPayload = cart.map((c) => ({
        product_id: c.product.id,
        name: c.product.name,
        price: c.product.price,
        quantity: c.quantity,
      }));

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customer_name: customerName.trim(),
          phone: phone.trim(),
          region,
          city: city.trim(),
          notes: notes.trim(),
          items: itemsPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر إتمام الطلب');

      // Deduct ordered quantities from local UI state immediately (already committed atomically in Supabase)
      setProducts((prev) =>
        prev.map((p) => {
          const ordered = cart.find((c) => c.product.id === p.id);
          return ordered ? { ...p, stock: Math.max(0, p.stock - ordered.quantity) } : p;
        })
      );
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
          : cart.map((c) => ({ name: c.product.name, quantity: c.quantity, price: c.product.price })),
      });
      setCart([]);
      setCartStep('success');
      trackMetaEvent('Purchase', { value: Number(data.total), currency: 'ILS' });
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
      String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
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
    <thead>
      <tr>
        <th>#</th>
        <th>الصنف</th>
        <th>الكمية</th>
        <th>سعر الوحدة</th>
        <th>المجموع</th>
      </tr>
    </thead>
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
      <Navbar
        cartCount={cartCount}
        onOpenCart={() => {
          setCartStep('items');
          setCartOpen(true);
        }}
      />

      {toast && (
        <div className="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md text-center px-4 py-3 rounded-xl bg-seedora-900 text-seedora-cream border border-seedora-cream/40 shadow-xl text-xs sm:text-sm font-bold">
          {toast}
        </div>
      )}

      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 pt-4 pb-10 md:py-6 space-y-5 sm:space-y-7">
        {configError && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs sm:text-sm">
            <strong>تنبيه إعداد Supabase:</strong> {configError}. تأكد من إضافة متغيرات البيئة في <code className="font-mono">.env.local</code> وتشغيل <code className="font-mono">supabase/schema.sql</code>.
          </div>
        )}

        {/* HERO */}
        <section className="relative rounded-2xl sm:rounded-3xl overflow-hidden bg-seedora-900 text-white shadow-lg">
          <img
            src="/images/hero.jpg"
            alt="Seedora Greenhouse"
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-l from-seedora-950/95 via-seedora-900/80 to-seedora-900/45" />
          <div className="relative z-10 p-5 sm:p-10 lg:p-12 max-w-2xl space-y-3 sm:space-y-4">
            <h1 className="text-xl sm:text-4xl font-extrabold leading-snug sm:leading-tight">
              كل ما تحتاجه أرضك لتزدهر <span className="text-seedora-cream">بجودة موثوقة</span>
            </h1>
            <p className="text-xs sm:text-base text-white/85 leading-relaxed">
              أدوات زراعية احترافية، بذور عالية الإنبات، أسمدة متوازنة وعضوية، ومبيدات معتمدة — مع استشارة ودردشة فورية مع الإدارة.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <a
                href="#catalog"
                className="w-full sm:w-auto justify-center px-5 py-3 rounded-xl bg-seedora-cream hover:bg-seedora-creamDark text-seedora-950 font-extrabold text-sm shadow inline-flex items-center gap-2"
              >
                <ShoppingBasket className="w-4 h-4" />
                <span>تصفح المنتجات</span>
              </a>
              <Link
                href="/contact"
                className="w-full sm:w-auto justify-center px-5 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 font-bold text-sm backdrop-blur-sm inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>تواصل مع الإدارة مباشرة</span>
              </Link>
            </div>
          </div>
        </section>

        {/* CATALOG */}
        <section id="catalog" className="space-y-4 sm:space-y-5 -mt-1 sm:-mt-2">
          {/* Elevated & Larger Category Buttons */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap sm:overflow-visible">
            {CATEGORIES.map((c) => {
              const Icon = CATEGORY_ICONS[c.id];
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`shrink-0 px-3 sm:px-4 py-1.5 sm:py-2 min-h-[36px] sm:min-h-[40px] rounded-xl text-xs sm:text-sm font-bold border flex items-center gap-1.5 transition-all active:scale-95 ${
                    active
                      ? 'bg-seedora-900 text-seedora-cream border-seedora-900 shadow-sm'
                      : 'bg-white text-seedora-950 border-slate-200 hover:border-seedora-900/50 hover:bg-seedora-50/60 shadow-sm'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-2xl font-extrabold text-seedora-950">الأصناف والمنتجات الزراعية</h2>
              <p className="text-xs sm:text-sm text-slate-500">المخزون والأسعار متصلة مباشرة بقاعدة بيانات Supabase</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث عن بذور، سماد، مقص..."
                  className="w-full pr-9 pl-3 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-seedora-900 outline-none text-base sm:text-sm"
                />
              </div>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value as typeof sort)}
                className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-700 outline-none"
              >
                <option value="default">الترتيب الافتراضي</option>
                <option value="price-asc">السعر: الأقل أولاً</option>
                <option value="price-desc">السعر: الأعلى أولاً</option>
                <option value="stock-desc">الأكثر توفراً</option>
              </select>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
              لا توجد أصناف مطابقة حالياً.
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
              {filteredProducts.map((p) => {
                const inCart = getCartQty(p.id);
                const outOfStock = p.stock <= 0;
                const lowStock = p.stock > 0 && p.stock <= 5;
                return (
                  <article
                    key={p.id}
                    className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col"
                  >
                    <div
                      className="relative aspect-[4/3] bg-slate-100 overflow-hidden cursor-pointer"
                      onClick={() => setDetailProduct(p)}
                    >
                      <img
                        src={p.image_url || '/images/tools.jpg'}
                        alt={p.name}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded-lg bg-seedora-950/80 text-seedora-cream text-[10px] sm:text-[11px] font-bold">
                        {getCategoryLabel(p.category)}
                      </span>
                      {p.is_pinned && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-amber-400 text-seedora-950 text-[10px] font-extrabold flex items-center gap-0.5 shadow-sm">
                          <Pin className="w-3 h-3" /> مميز
                        </span>
                      )}
                      {p.category === 'pesticides' && (
                        <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md bg-rose-700/90 text-white text-[10px] font-bold flex items-center gap-0.5">
                          <ShieldAlert className="w-3 h-3" /> أمان
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 sm:p-4 flex-1 flex flex-col">
                      <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                        <span className="text-[10px] sm:text-[11px] font-semibold text-slate-400 truncate max-w-[90px] sm:max-w-none">{p.unit}</span>
                        {outOfStock ? (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">نفد</span>
                        ) : lowStock ? (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">متبقي {p.stock}</span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">متوفر</span>
                        )}
                      </div>
                      <h3
                        onClick={() => setDetailProduct(p)}
                        className="font-extrabold text-xs sm:text-base text-seedora-950 leading-snug cursor-pointer line-clamp-2"
                      >
                        {p.name}
                      </h3>
                      <p className="hidden sm:block text-xs text-slate-500 mt-1.5 line-clamp-2 flex-1">{p.description}</p>
                      <div className="mt-auto pt-2.5 sm:pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="text-sm sm:text-lg font-extrabold text-seedora-900">{formatPrice(p.price)}</span>
                        <button
                          type="button"
                          disabled={outOfStock || inCart >= p.stock}
                          onClick={() => addToCart(p)}
                          className={`w-full sm:w-auto justify-center px-2.5 sm:px-3.5 py-2 min-h-[38px] rounded-xl text-[11px] sm:text-xs font-extrabold flex items-center gap-1 transition-colors ${
                            outOfStock || inCart >= p.stock
                              ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                              : 'bg-seedora-900 hover:bg-seedora-800 active:scale-95 text-seedora-cream'
                          }`}
                        >
                          <PlusCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                          <span>{outOfStock ? 'غير متوفر' : inCart > 0 ? `بالسلة (${inCart})` : 'أضف للسلة'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <Footer />

      {/* FLOATING CHAT BUTTON (Desktop only; mobile uses bottom nav) */}
      <Link
        href="/contact"
        className="hidden md:flex fixed bottom-5 left-5 z-30 bg-seedora-900 hover:bg-seedora-800 text-seedora-cream border-2 border-seedora-cream/60 shadow-xl rounded-full px-4 py-3 items-center gap-2 font-bold text-sm"
      >
        <MessageCircle className="w-5 h-5" />
        <span>دردشة مباشرة مع الإدارة</span>
      </Link>

      {/* PRODUCT DETAIL MODAL (Bottom Sheet on Mobile, Centered Modal on Desktop) */}
      {detailProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setDetailProduct(null)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-52 sm:h-56 bg-slate-100 shrink-0">
              <img src={detailProduct.image_url || '/images/tools.jpg'} alt={detailProduct.name} className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => setDetailProduct(null)}
                className="absolute top-3 left-3 w-10 h-10 rounded-full bg-black/60 text-white flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg sm:text-xl font-extrabold text-seedora-950">{detailProduct.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {getCategoryLabel(detailProduct.category)} • {detailProduct.unit} • {detailProduct.sku}
                  </p>
                </div>
                <span className="text-lg sm:text-xl font-extrabold text-seedora-900 shrink-0">{formatPrice(detailProduct.price)}</span>
              </div>
              <p className="text-sm text-slate-700 leading-relaxed">{detailProduct.description}</p>
              {detailProduct.safety_note && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex gap-2">
                  <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0" />
                  <div>
                    <strong>إرشادات السلامة:</strong> {detailProduct.safety_note}
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-emerald-700">المتوفر: {detailProduct.stock}</span>
                  <Link
                    href={`/product/${encodeURIComponent(detailProduct.sku)}`}
                    className="text-xs font-bold text-seedora-900 underline"
                  >
                    فتح صفحة المنتج
                  </Link>
                </div>
                <button
                  type="button"
                  disabled={detailProduct.stock <= 0}
                  onClick={() => {
                    addToCart(detailProduct);
                    setDetailProduct(null);
                  }}
                  className="flex-1 sm:flex-none px-6 py-3 rounded-xl bg-seedora-900 hover:bg-seedora-800 disabled:bg-slate-200 text-seedora-cream font-extrabold text-sm"
                >
                  أضف إلى السلة
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CART DRAWER */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex justify-end"
          onClick={() => setCartOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white h-[100dvh] shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-seedora-900 text-white flex items-center justify-between shrink-0">
              <h2 className="font-extrabold text-base sm:text-lg">سلة المشتريات ({cartCount})</h2>
              <button type="button" onClick={() => setCartOpen(false)} className="p-2 rounded-lg hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto brand-scroll p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              {cartStep === 'success' && createdOrder ? (
                <div className="py-2 space-y-4">
                  <div className="text-center space-y-1.5">
                    <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 text-seedora-900 flex items-center justify-center">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <h3 className="text-lg font-extrabold text-seedora-950">تم استلام طلبك بنجاح!</h3>
                    <p className="text-xs text-slate-500">فاتورة طلبك جاهزة ويمكنك حفظها بصيغة PDF</p>
                  </div>

                  {/* Branded Invoice Card */}
                  <div className="rounded-2xl border border-seedora-900/20 bg-white overflow-hidden shadow-sm text-xs">
                    <div className="bg-seedora-900 text-seedora-cream px-4 py-3 flex items-center justify-between">
                      <span className="font-extrabold">فاتورة Seedora</span>
                      <span className="font-mono font-bold" dir="ltr">{createdOrder.order_code}</span>
                    </div>
                    <div className="p-3.5 space-y-2.5">
                      <div className="bg-seedora-50 rounded-xl p-2.5 space-y-1 border border-seedora-100">
                        <div className="flex justify-between"><span className="text-slate-500">العميل:</span><strong>{createdOrder.customer_name}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500">الهاتف:</span><strong dir="ltr">{createdOrder.phone}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500">المنطقة:</span><strong>{createdOrder.region_label}</strong></div>
                        <div className="flex justify-between"><span className="text-slate-500">العنوان:</span><strong>{createdOrder.city}</strong></div>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {createdOrder.items.map((it, idx) => (
                          <div key={idx} className="py-1.5 flex justify-between gap-2">
                            <span className="text-slate-700">{it.name} × {it.quantity}</span>
                            <strong className="shrink-0">{formatPrice(it.price * it.quantity)}</strong>
                          </div>
                        ))}
                      </div>

                      <div className="pt-2 border-t border-slate-200 space-y-1">
                        <div className="flex justify-between text-slate-600"><span>المجموع الفرعي:</span><span>{formatPrice(createdOrder.subtotal)}</span></div>
                        <div className="flex justify-between text-slate-600"><span>التوصيل ({createdOrder.region_label}):</span><span>{formatPrice(createdOrder.delivery_fee)}</span></div>
                        <div className="flex justify-between text-sm font-extrabold text-seedora-950 pt-1 border-t border-slate-200">
                          <span>الإجمالي النهائي:</span>
                          <span>{formatPrice(createdOrder.total)}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={handleSaveInvoicePdf}
                      className="w-full py-3.5 rounded-xl bg-seedora-900 hover:bg-seedora-800 text-seedora-cream font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm"
                    >
                      <FileDown className="w-4 h-4" />
                      <span>حفظ الفاتورة بصيغة PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCartOpen(false)}
                      className="w-full py-3 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-sm"
                    >
                      متابعة التسوق
                    </button>
                  </div>
                </div>
              ) : cart.length === 0 ? (
                <div className="text-center py-16 space-y-3">
                  <ShoppingCart className="w-10 h-10 mx-auto text-slate-300" />
                  <p className="font-bold text-slate-700">السلة فارغة</p>
                </div>
              ) : cartStep === 'checkout' ? (
                <form onSubmit={handleCheckoutSubmit} className="space-y-3.5">
                  <button
                    type="button"
                    onClick={() => setCartStep('items')}
                    className="text-xs font-bold text-seedora-900 hover:underline py-1"
                  >
                    &rarr; العودة للسلة
                  </button>
                  <h3 className="font-extrabold text-base text-seedora-950">بيانات التوصيل وإتمام الطلب</h3>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">الاسم الكامل *</label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-base sm:text-sm outline-none focus:border-seedora-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">رقم الهاتف *</label>
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="059XXXXXXX"
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-base sm:text-sm text-right outline-none focus:border-seedora-900"
                    />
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
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="مثال: الخليل - دوار المنارة"
                      className="w-full px-3.5 py-3 rounded-xl border border-slate-300 text-base sm:text-sm outline-none focus:border-seedora-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظات (اختياري)</label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm outline-none"
                    />
                  </div>
                  {checkoutError && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                      {checkoutError}
                    </div>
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
              ) : (
                <div className="space-y-3">
                  {cart.map((it) => (
                    <div key={it.product.id} className="flex gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70">
                      <img src={it.product.image_url} alt={it.product.name} className="w-16 h-16 rounded-lg object-cover shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-sm text-seedora-950 truncate">{it.product.name}</div>
                        <div className="text-xs text-slate-500">{formatPrice(it.product.price)}</div>
                        <div className="flex items-center justify-between mt-2">
                          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-0.5">
                            <button type="button" onClick={() => updateCartQty(it.product.id, -1)} className="w-8 h-8 font-bold text-base">-</button>
                            <span className="text-xs font-extrabold px-1">{it.quantity}</span>
                            <button type="button" onClick={() => updateCartQty(it.product.id, 1)} className="w-8 h-8 font-bold text-base">+</button>
                          </div>
                          <span className="font-extrabold text-sm text-seedora-900">
                            {formatPrice(it.product.price * it.quantity)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="pt-4 border-t border-slate-200 space-y-2 text-sm">
                    <div className="flex justify-between text-base font-extrabold text-seedora-950">
                      <span>المجموع الفرعي</span>
                      <span>{formatPrice(subtotal)}</span>
                    </div>
                    <p className="text-xs text-slate-500">تُحسب رسوم التوصيل في الخطوة التالية بعد اختيار المنطقة.</p>
                    {belowMinOrder && (
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold leading-relaxed">
                        الحد الأدنى للطلب هو <strong>{formatPrice(MIN_ORDER_AMOUNT)}</strong>. أضف أصنافاً بقيمة{' '}
                        <strong>{formatPrice(remainingForMin)}</strong> إضافية للمتابعة.
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={belowMinOrder}
                      onClick={() => setCartStep('checkout')}
                      className={`w-full mt-2 py-3.5 rounded-xl font-extrabold text-sm transition-colors ${
                        belowMinOrder
                          ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                          : 'bg-seedora-900 hover:bg-seedora-800 text-seedora-cream'
                      }`}
                    >
                      {belowMinOrder ? `الحد الأدنى للطلب ${formatPrice(MIN_ORDER_AMOUNT)}` : 'متابعة لإتمام الطلب'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
