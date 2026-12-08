'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BarChart3,
  GripVertical,
  Link2,
  LogOut,
  MessageSquare,
  Package,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Send,
  ShoppingCart,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import Navbar from '@/components/Navbar';
import {
  CATEGORIES,
  ORDER_STATUS_META,
  formatDateTime,
  formatPrice,
  getCategoryLabel,
  getDefaultCategoryImage,
  getRegionLabel,
} from '@/lib/constants';
import { createClient } from '@/lib/supabase/client';
import type { ChatMessage, ChatSession, Order, OrderStatus, Product, ProductCategory } from '@/types/database';

interface Props {
  adminEmail: string;
  secretSlug: string;
  initialProducts: Product[];
  initialOrders: Order[];
  initialChats: ChatSession[];
}

export default function AdminDashboardClient({
  adminEmail,
  secretSlug,
  initialProducts,
  initialOrders,
  initialChats,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<'overview' | 'products' | 'orders' | 'chats'>('overview');
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [orders, setOrders] = useState<Order[]>(initialOrders);
  const [chats, setChats] = useState<ChatSession[]>(initialChats);
  const [toast, setToast] = useState<string | null>(null);

  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodForm, setProdForm] = useState({
    name: '',
    sku: '',
    category: 'tools' as ProductCategory,
    price: 50,
    stock: 15,
    unit: 'قطعة',
    description: '',
    safety_note: '',
    image_url: '/images/tools.jpg',
  });
  const [uploadingImg, setUploadingImg] = useState(false);
  const [savingProd, setSavingProd] = useState(false);

  const [prodCatFilter, setProdCatFilter] = useState<'all' | ProductCategory>('all');
  const [draggedPinId, setDraggedPinId] = useState<string | null>(null);
  const [dragOverPinId, setDragOverPinId] = useState<string | null>(null);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | OrderStatus>('all');

  const [selectedChatId, setSelectedChatId] = useState<string | null>(initialChats[0]?.id ?? null);
  const [mobileChatOpen, setMobileChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const chatFeedRef = useRef<HTMLDivElement | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3000);
  };

  // Smart background sync every 30 seconds (paused automatically when tab is hidden)
  useEffect(() => {
    const syncData = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      try {
        const [ordRes, chatRes] = await Promise.all([
          fetch('/api/portal/orders', { cache: 'no-store' }),
          fetch('/api/portal/chats', { cache: 'no-store' }),
        ]);
        if (ordRes.status === 401 || chatRes.status === 401) {
          router.push(`/portal/${secretSlug}/login`);
          return;
        }
        if (ordRes.ok) {
          const d = await ordRes.json();
          if (d.orders) setOrders(d.orders as Order[]);
        }
        if (chatRes.ok) {
          const d = await chatRes.json();
          if (d.chats) setChats(d.chats as ChatSession[]);
        }
        if (tab === 'chats' && selectedChatId) {
          const msgRes = await fetch(`/api/portal/chats?session_id=${selectedChatId}`, { cache: 'no-store' });
          if (msgRes.ok) {
            const d = await msgRes.json();
            if (d.messages) setChatMessages(d.messages as ChatMessage[]);
          }
        }
      } catch {
        // ignore transient network errors
      }
    };

    const timer = setInterval(syncData, 30000);
    return () => clearInterval(timer);
  }, [tab, selectedChatId, router, secretSlug]);

  // Load thread when selecting a chat session
  useEffect(() => {
    if (!selectedChatId) {
      setChatMessages([]);
      return;
    }
    const loadThread = async () => {
      const res = await fetch(`/api/portal/chats?session_id=${selectedChatId}`, { cache: 'no-store' });
      if (res.ok) {
        const d = await res.json();
        if (d.messages) setChatMessages(d.messages as ChatMessage[]);
        setChats((prev) => prev.map((c) => (c.id === selectedChatId ? { ...c, unread_by_admin: 0 } : c)));
      }
    };
    loadThread();
  }, [selectedChatId]);

  useEffect(() => {
    if (chatFeedRef.current) {
      chatFeedRef.current.scrollTop = chatFeedRef.current.scrollHeight;
    }
  }, [chatMessages, mobileChatOpen]);

  const totalRevenue = useMemo(
    () => orders.filter((o) => o.status !== 'cancelled').reduce((s, o) => s + Number(o.total), 0),
    [orders]
  );
  const pendingOrdersCount = useMemo(() => orders.filter((o) => o.status === 'pending').length, [orders]);
  const lowStockCount = useMemo(() => products.filter((p) => p.stock <= 5).length, [products]);
  const unreadChatsCount = useMemo(() => chats.reduce((s, c) => s + (c.unread_by_admin || 0), 0), [chats]);

  const openAddProduct = () => {
    setEditingProduct(null);
    setProdForm({
      name: '',
      sku: `PRD-${Math.floor(500 + Math.random() * 499)}`,
      category: 'tools',
      price: 50,
      stock: 15,
      unit: 'قطعة',
      description: '',
      safety_note: '',
      image_url: '/images/tools.jpg',
    });
    setProdModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setProdForm({
      name: p.name,
      sku: p.sku,
      category: p.category,
      price: Number(p.price),
      stock: p.stock,
      unit: p.unit,
      description: p.description,
      safety_note: p.safety_note,
      image_url: p.image_url,
    });
    setProdModalOpen(true);
  };

  const handleImageUpload = async (file: File) => {
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/portal/upload', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل رفع الصورة');
      setProdForm((f) => ({ ...f, image_url: data.url }));
      notify('تم رفع صورة الصنف بنجاح');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'فشل رفع الصورة');
    } finally {
      setUploadingImg(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProd(true);
    try {
      const payload = {
        ...prodForm,
        image_url: prodForm.image_url || getDefaultCategoryImage(prodForm.category),
      };
      const res = await fetch('/api/portal/products', {
        method: editingProduct ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingProduct ? { id: editingProduct.id, ...payload } : payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حفظ الصنف');

      if (editingProduct) {
        setProducts((prev) => prev.map((p) => (p.id === editingProduct.id ? (data.product as Product) : p)));
        notify('تم تحديث الصنف بنجاح');
      } else {
        setProducts((prev) => [data.product as Product, ...prev]);
        notify('تمت إضافة الصنف الجديد إلى المتجر');
      }
      setProdModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر حفظ الصنف');
    } finally {
      setSavingProd(false);
    }
  };

  const updateStock = async (p: Product, nextStock: number) => {
    const safeStock = Math.max(0, nextStock);
    const res = await fetch('/api/portal/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, stock: safeStock }),
    });
    if (res.ok) {
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, stock: safeStock } : x)));
    }
  };

  const toggleActive = async (p: Product) => {
    const next = !p.is_active;
    const res = await fetch('/api/portal/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, is_active: next }),
    });
    if (res.ok) {
      setProducts((prev) => prev.map((x) => (x.id === p.id ? { ...x, is_active: next } : x)));
      notify(next ? 'تم عرض الصنف بالمتجر' : 'تم إخفاء الصنف');
    }
  };


  const pinnedProducts = useMemo(
    () =>
      products
        .filter((p) => p.is_pinned)
        .sort((a, b) => (a.pin_order ?? 0) - (b.pin_order ?? 0)),
    [products]
  );


  const copyProductAdLink = async (p: Product) => {
    const url = `${window.location.origin}/product/${encodeURIComponent(p.sku)}`;
    try {
      await navigator.clipboard.writeText(url);
      notify(`تم نسخ رابط الإعلان: ${url}`);
    } catch {
      notify(url);
    }
  };

  const togglePin = async (p: Product) => {
    const nextPinned = !p.is_pinned;
    const nextOrder = nextPinned ? pinnedProducts.length : 0;
    const res = await fetch('/api/portal/products', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: p.id, is_pinned: nextPinned, pin_order: nextOrder }),
    });
    if (res.ok) {
      setProducts((prev) =>
        prev.map((x) => (x.id === p.id ? { ...x, is_pinned: nextPinned, pin_order: nextOrder } : x))
      );
      notify(nextPinned ? `تم تثبيت "${p.name}" في أعلى المتجر` : `تم إلغاء تثبيت "${p.name}"`);
    }
  };

  const persistPinnedOrder = async (ordered: Product[]) => {
    const orderMap = new Map(ordered.map((p, idx) => [p.id, idx]));
    setProducts((prev) =>
      prev.map((p) => (orderMap.has(p.id) ? { ...p, is_pinned: true, pin_order: orderMap.get(p.id)! } : p))
    );
    const res = await fetch('/api/portal/products', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ordered_ids: ordered.map((p) => p.id) }),
    });
    if (res.ok) {
      notify('تم حفظ ترتيب الأصناف المثبتة');
    } else {
      notify('تعذر حفظ الترتيب');
    }
  };

  const handlePinDrop = async (targetId: string) => {
    if (!draggedPinId || draggedPinId === targetId) {
      setDraggedPinId(null);
      setDragOverPinId(null);
      return;
    }
    const list = [...pinnedProducts];
    const fromIdx = list.findIndex((p) => p.id === draggedPinId);
    const toIdx = list.findIndex((p) => p.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    setDraggedPinId(null);
    setDragOverPinId(null);
    await persistPinnedOrder(list);
  };

  const movePinnedByOffset = async (id: string, delta: -1 | 1) => {
    const list = [...pinnedProducts];
    const idx = list.findIndex((p) => p.id === id);
    const nextIdx = idx + delta;
    if (idx === -1 || nextIdx < 0 || nextIdx >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(nextIdx, 0, moved);
    await persistPinnedOrder(list);
  };

  const deleteProduct = async (id: string) => {
    const res = await fetch(`/api/portal/products?id=${id}`, { method: 'DELETE' });
    if (res.ok) {
      setProducts((prev) => prev.filter((x) => x.id !== id));
      notify('تم حذف الصنف');
    }
  };

  const handleOrderStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    const res = await fetch('/api/portal/orders', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_id: orderId, status: nextStatus }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify(data.error || 'تعذر تحديث الحالة');
      return;
    }
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o)));
    const prodRes = await fetch('/api/portal/products', { cache: 'no-store' });
    if (prodRes.ok) {
      const pd = await prodRes.json();
      if (pd.products) setProducts(pd.products as Product[]);
    }
    notify(`تم تحديث حالة الطلب إلى "${ORDER_STATUS_META[nextStatus].label}"`);
  };

  const handleAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChatId || !replyText.trim()) return;
    const body = replyText.trim();
    setReplyText('');

    const res = await fetch('/api/portal/chats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: selectedChatId, body }),
    });
    const data = await res.json();
    if (res.ok && data.message) {
      setChatMessages((prev) => [...prev, data.message as ChatMessage]);
      // Notify customer Realtime channel instantly
      try {
        const supabase = createClient();
        const ch = supabase.channel(`seedora-chat-${selectedChatId}`);
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            ch.send({ type: 'broadcast', event: 'new_message', payload: { session_id: selectedChatId } });
            setTimeout(() => supabase.removeChannel(ch), 800);
          }
        });
      } catch {
        // fallback polling on customer side handles delivery
      }
    }
  };

  const handleLogout = async () => {
    await fetch('/api/portal/logout', { method: 'POST' });
    router.push(`/portal/${secretSlug}/login`);
    router.refresh();
  };

  const visibleProducts = products.filter((p) => {
    if (prodCatFilter !== 'all' && p.category !== prodCatFilter) return false;
    if (lowStockOnly && p.stock > 5) return false;
    return true;
  });

  const visibleOrders = orders.filter((o) => (orderStatusFilter === 'all' ? true : o.status === orderStatusFilter));
  const selectedChat = chats.find((c) => c.id === selectedChatId) ?? null;

  return (
    <>
      <Navbar />

      {toast && (
        <div className="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md text-center px-4 py-3 rounded-xl bg-seedora-900 text-seedora-cream border border-seedora-cream/40 shadow-xl text-xs sm:text-sm font-bold">
          {toast}
        </div>
      )}

      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 pt-4 pb-24 md:py-6 space-y-4 sm:space-y-5">
        {/* HEADER */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-seedora-900 text-seedora-cream text-[11px] font-bold">بوابة الإدارة الخاصة</span>
                <span className="text-[11px] text-slate-400" dir="ltr">{adminEmail}</span>
              </div>
              <h1 className="text-lg sm:text-2xl font-extrabold text-seedora-950 mt-1">إدارة متجر Seedora</h1>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden px-3 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 flex items-center gap-1 shrink-0"
            >
              <LogOut className="w-4 h-4" /> خروج
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setTab('overview')}
              className={`shrink-0 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 ${
                tab === 'overview' ? 'bg-seedora-900 text-seedora-cream' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <BarChart3 className="w-4 h-4" /> نظرة عامة
            </button>
            <button
              type="button"
              onClick={() => setTab('products')}
              className={`shrink-0 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 ${
                tab === 'products' ? 'bg-seedora-900 text-seedora-cream' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <Package className="w-4 h-4" /> الأصناف ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`shrink-0 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 ${
                tab === 'orders' ? 'bg-seedora-900 text-seedora-cream' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <ShoppingCart className="w-4 h-4" /> الطلبات
              {pendingOrdersCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-seedora-950 text-[11px] font-extrabold">
                  {pendingOrdersCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('chats')}
              className={`shrink-0 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 ${
                tab === 'chats' ? 'bg-seedora-900 text-seedora-cream' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <MessageSquare className="w-4 h-4" /> الدردشات
              {unreadChatsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[11px] font-extrabold">
                  {unreadChatsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="hidden lg:flex shrink-0 px-3 py-2 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 hover:bg-rose-100 items-center gap-1"
            >
              <LogOut className="w-4 h-4" /> خروج
            </button>
          </div>
        </div>

        {/* OVERVIEW TAB */}
        {tab === 'overview' && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500">إجمالي المبيعات</div>
              <div className="text-xl sm:text-2xl font-extrabold text-seedora-950 mt-2">{formatPrice(totalRevenue)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500">طلبات قيد المراجعة</div>
              <div className="text-xl sm:text-2xl font-extrabold text-amber-700 mt-2">{pendingOrdersCount}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500">أصناف منخفضة المخزون</div>
              <div className="text-xl sm:text-2xl font-extrabold text-rose-700 mt-2">{lowStockCount}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500">رسائل غير مقروءة</div>
              <div className="text-xl sm:text-2xl font-extrabold text-seedora-900 mt-2">{unreadChatsCount}</div>
            </div>
          </div>
        )}

        {/* PRODUCTS TAB */}
        {tab === 'products' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={prodCatFilter}
                  onChange={(e) => setProdCatFilter(e.target.value as 'all' | ProductCategory)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold cursor-pointer">
                  <input type="checkbox" checked={lowStockOnly} onChange={(e) => setLowStockOnly(e.target.checked)} />
                  <span>النواقص فقط (&le; 5)</span>
                </label>
              </div>
              <button
                type="button"
                onClick={openAddProduct}
                className="w-full sm:w-auto justify-center px-4 py-2.5 rounded-xl bg-seedora-900 hover:bg-seedora-800 text-seedora-cream font-extrabold text-xs sm:text-sm flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> إضافة صنف جديد
              </button>
            </div>

            {/* PINNED PRODUCTS DRAG & DROP BOARD */}
            {pinnedProducts.length > 0 && (
              <div className="p-3.5 sm:p-4 bg-amber-50/70 border-b border-amber-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Pin className="w-4 h-4 text-amber-700" />
                    <h3 className="font-extrabold text-xs sm:text-sm text-seedora-950">
                      الأصناف المثبتة في الأعلى ({pinnedProducts.length}) — اسحب البطاقات لترتيب ظهورها
                    </h3>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {pinnedProducts.map((p, idx) => (
                    <div
                      key={p.id}
                      draggable
                      onDragStart={() => setDraggedPinId(p.id)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverPinId !== p.id) setDragOverPinId(p.id);
                      }}
                      onDragLeave={() => setDragOverPinId((prev) => (prev === p.id ? null : prev))}
                      onDrop={(e) => {
                        e.preventDefault();
                        handlePinDrop(p.id);
                      }}
                      onDragEnd={() => {
                        setDraggedPinId(null);
                        setDragOverPinId(null);
                      }}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl bg-white border-2 cursor-grab active:cursor-grabbing transition-all select-none ${
                        dragOverPinId === p.id
                          ? 'border-seedora-900 scale-[1.02] shadow-md'
                          : draggedPinId === p.id
                          ? 'opacity-50 border-amber-400'
                          : 'border-amber-200 hover:border-seedora-900/40'
                      }`}
                    >
                      <GripVertical className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="w-6 h-6 rounded-full bg-seedora-900 text-seedora-cream text-xs font-extrabold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <img src={p.image_url} alt={p.name} className="w-10 h-10 rounded-lg object-cover border shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-xs text-seedora-950 truncate">{p.name}</div>
                        <div className="text-[11px] text-seedora-800 font-semibold">{formatPrice(p.price)}</div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePinnedByOffset(p.id, -1)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-30"
                          title="تحريك للأعلى"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pinnedProducts.length - 1}
                          onClick={() => movePinnedByOffset(p.id, 1)}
                          className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-30"
                          title="تحريك للأسفل"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => togglePin(p)}
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700"
                          title="إلغاء التثبيت"
                        >
                          <PinOff className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* MOBILE INVENTORY CARDS */}
            <div className="md:hidden divide-y divide-slate-100">
              {visibleProducts.map((p) => (
                <div key={p.id} className="p-3.5 space-y-3">
                  <div className="flex items-start gap-3">
                    <img src={p.image_url} alt={p.name} className="w-14 h-14 rounded-xl object-cover border shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="font-extrabold text-sm text-seedora-950 leading-snug">{p.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{getCategoryLabel(p.category)} • {p.unit}</div>
                      <div className="flex items-center justify-between mt-1.5">
                        <span className="font-extrabold text-sm text-seedora-900">{formatPrice(p.price)}</span>
                        <button
                          type="button"
                          onClick={() => toggleActive(p)}
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            p.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          {p.is_active ? 'معروض' : 'مخفي'}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 bg-slate-100 rounded-xl p-1">
                      <button type="button" onClick={() => updateStock(p, p.stock - 1)} className="w-8 h-8 rounded-lg bg-white font-bold shadow-sm">-</button>
                      <input
                        type="number"
                        min={0}
                        value={p.stock}
                        onChange={(e) => updateStock(p, parseInt(e.target.value, 10) || 0)}
                        className="w-12 text-center font-extrabold text-sm bg-transparent outline-none"
                      />
                      <button type="button" onClick={() => updateStock(p, p.stock + 1)} className="w-8 h-8 rounded-lg bg-white font-bold shadow-sm">+</button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => togglePin(p)}
                        className={`p-2 rounded-xl ${p.is_pinned ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}
                        title={p.is_pinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى'}
                      >
                        {p.is_pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => copyProductAdLink(p)}
                        className="p-2 rounded-xl bg-seedora-50 text-seedora-900"
                        title="نسخ رابط المنتج لإعلانات ميتا"
                      >
                        <Link2 className="w-4 h-4" />
                      </button>
                      <button type="button" onClick={() => openEditProduct(p)} className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1">
                        <Pencil className="w-3.5 h-3.5" /> تعديل
                      </button>
                      <button type="button" onClick={() => deleteProduct(p.id)} className="p-2 rounded-xl bg-rose-50 text-rose-700">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* DESKTOP TABLE */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right text-sm">
                <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">الصنف</th>
                    <th className="py-3 px-4">التصنيف</th>
                    <th className="py-3 px-4">السعر</th>
                    <th className="py-3 px-4">التحكم بالكمية</th>
                    <th className="py-3 px-4">الحالة</th>
                    <th className="py-3 px-4">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <img src={p.image_url} alt={p.name} className="w-11 h-11 rounded-lg object-cover border shrink-0" />
                          <div>
                            <div className="font-bold text-seedora-950">{p.name}</div>
                            <div className="text-xs text-slate-400">{p.sku} • {p.unit}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs font-bold text-slate-600">{getCategoryLabel(p.category)}</td>
                      <td className="py-3 px-4 font-extrabold text-seedora-900">{formatPrice(p.price)}</td>
                      <td className="py-3 px-4">
                        <div className="inline-flex items-center gap-1.5 bg-slate-100 rounded-xl p-1">
                          <button type="button" onClick={() => updateStock(p, p.stock - 1)} className="w-7 h-7 rounded-lg bg-white font-bold shadow-sm">-</button>
                          <input
                            type="number"
                            min={0}
                            value={p.stock}
                            onChange={(e) => updateStock(p, parseInt(e.target.value, 10) || 0)}
                            className="w-14 text-center font-extrabold text-sm bg-transparent outline-none"
                          />
                          <button type="button" onClick={() => updateStock(p, p.stock + 1)} className="w-7 h-7 rounded-lg bg-white font-bold shadow-sm">+</button>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => toggleActive(p)}
                          className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                            p.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'
                          }`}
                        >
                          {p.is_active ? 'معروض' : 'مخفي'}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => togglePin(p)}
                            className={`p-2 rounded-lg ${p.is_pinned ? 'bg-amber-100 text-amber-800 hover:bg-amber-200' : 'bg-slate-100 hover:bg-amber-50 text-slate-600'}`}
                            title={p.is_pinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى'}
                          >
                            {p.is_pinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => copyProductAdLink(p)}
                            className="p-2 rounded-lg bg-seedora-50 hover:bg-seedora-100 text-seedora-900"
                            title="نسخ رابط المنتج لإعلانات ميتا"
                          >
                            <Link2 className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => openEditProduct(p)} className="p-2 rounded-lg bg-slate-100 hover:bg-seedora-100">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button type="button" onClick={() => deleteProduct(p.id)} className="p-2 rounded-lg bg-slate-100 hover:bg-rose-100 text-rose-700">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ORDERS TAB */}
        {tab === 'orders' && (
          <div className="space-y-4">
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap">
              <button
                type="button"
                onClick={() => setOrderStatusFilter('all')}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border ${
                  orderStatusFilter === 'all' ? 'bg-seedora-900 text-seedora-cream' : 'bg-white text-slate-700'
                }`}
              >
                الكل ({orders.length})
              </button>
              {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setOrderStatusFilter(st)}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold border ${
                    orderStatusFilter === st ? 'bg-seedora-900 text-seedora-cream' : 'bg-white text-slate-700'
                  }`}
                >
                  {ORDER_STATUS_META[st].label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {visibleOrders.map((o) => (
                <div key={o.id} className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm sm:text-base text-seedora-950">{o.order_code}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${ORDER_STATUS_META[o.status].badgeClass}`}>
                          {ORDER_STATUS_META[o.status].label}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">{formatDateTime(o.created_at)}</div>
                    </div>
                    <select
                      value={o.status}
                      onChange={(e) => handleOrderStatusChange(o.id, e.target.value as OrderStatus)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold bg-slate-50"
                    >
                      {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((st) => (
                        <option key={st} value={st}>{ORDER_STATUS_META[st].label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="text-xs bg-seedora-50 p-3 rounded-xl space-y-1">
                    <div><strong>العميل:</strong> {o.customer_name} • <span dir="ltr">{o.phone}</span></div>
                    <div><strong>المنطقة:</strong> {getRegionLabel(o.region)} — <strong>العنوان:</strong> {o.city}</div>
                    {o.notes && <div><strong>ملاحظات:</strong> {o.notes}</div>}
                  </div>
                  <div className="space-y-1 text-xs">
                    {(o.order_items ?? []).map((it) => (
                      <div key={it.id} className="flex justify-between py-1 border-b border-slate-100 last:border-0">
                        <span>{it.product_name} × {it.quantity}</span>
                        <strong>{formatPrice(it.unit_price * it.quantity)}</strong>
                      </div>
                    ))}
                  </div>
                  <div className="flex justify-between pt-2 border-t text-sm font-extrabold text-seedora-900">
                    <span>الإجمالي النهائي</span>
                    <span>{formatPrice(o.total)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* LIVE CHATS TAB */}
        {tab === 'chats' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 h-[calc(100dvh-230px)] min-h-[460px] lg:h-[580px]">
            <div className={`${mobileChatOpen ? 'hidden lg:flex' : 'flex'} lg:col-span-4 lg:border-l border-slate-200 flex-col h-full overflow-hidden`}>
              <div className="p-3.5 sm:p-4 bg-slate-50 border-b font-extrabold text-sm shrink-0">رسائل العملاء ({chats.length})</div>
              <div className="flex-1 overflow-y-auto brand-scroll divide-y">
                {chats.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedChatId(c.id);
                      setMobileChatOpen(true);
                    }}
                    className={`w-full text-right p-4 hover:bg-seedora-50 transition-colors ${
                      selectedChatId === c.id ? 'bg-seedora-50 border-r-4 border-seedora-900' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-sm text-seedora-950">{c.first_name} {c.last_name}</span>
                      {c.unread_by_admin > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                          {c.unread_by_admin} جديد
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-seedora-800 font-semibold mt-0.5" dir="ltr" style={{ textAlign: 'right' }}>{c.phone}</div>
                    <div className="text-[11px] text-slate-400 mt-1">{c.topic}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className={`${mobileChatOpen ? 'flex' : 'hidden lg:flex'} lg:col-span-8 flex-col h-full overflow-hidden`}>
              {selectedChat ? (
                <>
                  <div className="p-3.5 sm:p-4 bg-seedora-900 text-white flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setMobileChatOpen(false)}
                      className="lg:hidden p-2 rounded-lg bg-white/15 hover:bg-white/25"
                      aria-label="العودة للمحادثات"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm sm:text-base truncate">{selectedChat.first_name} {selectedChat.last_name}</div>
                      <div className="text-[11px] sm:text-xs text-seedora-cream/85 truncate" dir="ltr" style={{ textAlign: 'right' }}>
                        {selectedChat.phone} — {selectedChat.topic}
                      </div>
                    </div>
                  </div>
                  <div ref={chatFeedRef} className="flex-1 overflow-y-auto brand-scroll p-3.5 sm:p-4 space-y-3 bg-[#f4f7f5]">
                    {chatMessages.map((m) => {
                      const isAdmin = m.sender === 'admin';
                      return (
                        <div key={m.id} className={`flex ${isAdmin ? 'justify-start' : 'justify-end'}`}>
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                              isAdmin ? 'bg-seedora-900 text-white' : 'bg-white text-slate-800 border border-slate-200'
                            }`}
                          >
                            <p className="text-sm whitespace-pre-wrap">{m.body}</p>
                            <div className={`text-[10px] mt-1 ${isAdmin ? 'text-white/65' : 'text-slate-400'}`}>
                              {formatDateTime(m.created_at)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <form onSubmit={handleAdminReply} className="p-2.5 sm:p-3.5 bg-white border-t flex items-center gap-2 shrink-0">
                    <input
                      type="text"
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder="اكتب رد الإدارة للعميل..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-base sm:text-sm outline-none focus:border-seedora-900"
                    />
                    <button
                      type="submit"
                      className="px-4 sm:px-5 py-2.5 rounded-xl bg-seedora-900 text-seedora-cream font-extrabold text-sm flex items-center gap-1.5 shrink-0"
                    >
                      <span className="hidden sm:inline">إرسال</span>
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-slate-400 text-sm">
                  اختر محادثة من القائمة
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ADD/EDIT PRODUCT MODAL */}
      {prodModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setProdModalOpen(false)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl w-full max-w-xl max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-seedora-900 text-white flex items-center justify-between sticky top-0">
              <h3 className="font-extrabold">{editingProduct ? 'تعديل الصنف' : 'إضافة صنف زراعي جديد'}</h3>
              <button type="button" onClick={() => setProdModalOpen(false)} className="p-1"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSaveProduct} className="p-5 space-y-3.5 text-sm pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">اسم الصنف *</label>
                  <input type="text" required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">رمز الصنف (SKU) *</label>
                  <input type="text" required value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">التصنيف</label>
                  <select
                    value={prodForm.category}
                    onChange={(e) => {
                      const cat = e.target.value as ProductCategory;
                      setProdForm({ ...prodForm, category: cat, image_url: getDefaultCategoryImage(cat) });
                    }}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-base sm:text-sm"
                  >
                    {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">الوحدة</label>
                  <input type="text" required value={prodForm.unit} onChange={(e) => setProdForm({ ...prodForm, unit: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">السعر (₪) *</label>
                  <input type="number" min={0} step="0.5" required value={prodForm.price} onChange={(e) => setProdForm({ ...prodForm, price: Number(e.target.value) })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">الكمية بالمخزون *</label>
                  <input type="number" min={0} required value={prodForm.stock} onChange={(e) => setProdForm({ ...prodForm, stock: parseInt(e.target.value, 10) || 0 })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">صورة الصنف (رفع إلى Supabase Storage)</label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <label className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5">
                    <Upload className="w-4 h-4" />
                    <span>{uploadingImg ? 'جاري الرفع...' : 'رفع صورة من الجهاز'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleImageUpload(f);
                      }}
                    />
                  </label>
                  <input
                    type="text"
                    value={prodForm.image_url}
                    onChange={(e) => setProdForm({ ...prodForm, image_url: e.target.value })}
                    className="flex-1 px-3 py-2.5 rounded-xl border border-slate-300 text-xs"
                    dir="ltr"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">الوصف</label>
                <textarea rows={2} value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm" />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">ملاحظة أمان (للمبيدات - اختياري)</label>
                <input type="text" value={prodForm.safety_note} onChange={(e) => setProdForm({ ...prodForm, safety_note: e.target.value })} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setProdModalOpen(false)} className="px-4 py-2.5 rounded-xl border font-bold text-slate-600">إلغاء</button>
                <button type="submit" disabled={savingProd} className="px-5 py-2.5 rounded-xl bg-seedora-900 text-seedora-cream font-extrabold">
                  {savingProd ? 'جاري الحفظ...' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
