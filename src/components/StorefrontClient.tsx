'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  LayoutGrid,
  Leaf,
  MessageCircle,
  PlusCircle,
  Search,
  ShieldAlert,
  ShoppingBasket,
  ShoppingCart,
  Sparkles,
  Sprout,
  Wrench,
  X,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { CATEGORIES, formatPrice, getCategoryLabel } from '@/lib/constants';
import type { CartItem, Product, ProductCategory } from '@/types/database';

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
  const [cartOpen, setCartOpen] = useState(false);
  const [cartStep, setCartStep] = useState<'items' | 'checkout' | 'success'>('items');
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<{ order_code: string; total: number } | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3000);
  };

  const MIN_ORDER_AMOUNT = 50;
  const cartCount = useMemo(() => cart.reduce((s, i) => s + i.quantity, 0), [cart]);
  const subtotal = useMemo(() => cart.reduce((s, i) => s + i.product.price * i.quantity, 0), [cart]);
  const belowMinOrder = subtotal < MIN_ORDER_AMOUNT;
  const remainingForMin = Math.max(0, MIN_ORDER_AMOUNT - subtotal);
  const deliveryFee = subtotal >= 200 || subtotal === 0 ? 0 : 20;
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
        order_code: data.order_code,
        total: Number(data.total),
      });
      setCart([]);
      setCartStep('success');
      notify(`تم تأكيد الطلب ${data.order_code} بنجاح`);
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'حدث خطأ أثناء إرسال الطلب');
    } finally {
      setSubmitting(false);
    }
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
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-seedora-cream/20 border border-seedora-cream/40 text-seedora-cream text-[11px] sm:text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>متجر Seedora الزراعي المتكامل</span>
            </div>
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
          <div className="flex items-center gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar pb-1.5 sm:flex-wrap sm:overflow-visible">
            {CATEGORIES.map((c) => {
              const Icon = CATEGORY_ICONS[c.id];
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`shrink-0 px-5 sm:px-6 py-3 sm:py-3.5 min-h-[48px] sm:min-h-[54px] rounded-2xl text-sm sm:text-base font-extrabold border-2 flex items-center gap-2 transition-all active:scale-95 ${
                    active
                      ? 'bg-seedora-900 text-seedora-cream border-seedora-900 shadow-md ring-2 ring-seedora-900/20'
                      : 'bg-white text-seedora-950 border-slate-200 hover:border-seedora-900/50 hover:bg-seedora-50/60 shadow-sm'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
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
                <span className="text-xs font-bold text-emerald-700">المتوفر: {detailProduct.stock}</span>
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
                <div className="text-center py-10 space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-seedora-900 flex items-center justify-center">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <h3 className="text-xl font-extrabold text-seedora-950">تم استلام طلبك بنجاح!</h3>
                  <p className="text-sm text-slate-600">
                    رقم الطلب: <strong className="text-seedora-900">{createdOrder.order_code}</strong>
                    <br />
                    الإجمالي: <strong>{formatPrice(createdOrder.total)}</strong>
                  </p>
                  <button
                    type="button"
                    onClick={() => setCartOpen(false)}
                    className="w-full py-3.5 rounded-xl bg-seedora-900 text-seedora-cream font-extrabold text-sm"
                  >
                    متابعة التسوق
                  </button>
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
                    <label className="block text-xs font-bold text-slate-700 mb-1">المدينة والعنوان *</label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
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
                    <div className="flex justify-between"><span>التوصيل:</span><span>{deliveryFee === 0 ? 'مجاني' : formatPrice(deliveryFee)}</span></div>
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
                    <div className="flex justify-between"><span>المجموع الفرعي</span><strong>{formatPrice(subtotal)}</strong></div>
                    <div className="flex justify-between"><span>التوصيل</span><strong>{deliveryFee === 0 ? 'مجاني' : formatPrice(deliveryFee)}</strong></div>
                    <div className="flex justify-between text-base font-extrabold text-seedora-950 pt-2 border-t">
                      <span>الإجمالي</span><span>{formatPrice(total)}</span>
                    </div>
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
