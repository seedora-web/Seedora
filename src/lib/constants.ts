import type { OrderStatus, ProductCategory } from '@/types/database';

export const CATEGORIES: { id: 'all' | ProductCategory; label: string; defaultImage: string }[] = [
  { id: 'all', label: 'الكل', defaultImage: '/images/tools.jpg' },
  { id: 'tools', label: 'أدوات زراعية', defaultImage: '/images/tools.jpg' },
  { id: 'seeds', label: 'بذور', defaultImage: '/images/seeds.jpg' },
  { id: 'fertilizers', label: 'أسمدة ومغذيات', defaultImage: '/images/fertilizers.jpg' },
  { id: 'pesticides', label: 'مبيدات وسموم زراعية', defaultImage: '/images/pesticides.jpg' },
];

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; badgeClass: string }> = {
  pending: { label: 'قيد المراجعة', badgeClass: 'bg-amber-100 text-amber-800 border-amber-200' },
  confirmed: { label: 'تم التأكيد', badgeClass: 'bg-blue-100 text-blue-800 border-blue-200' },
  shipping: { label: 'قيد التوصيل', badgeClass: 'bg-purple-100 text-purple-800 border-purple-200' },
  completed: { label: 'مكتمل', badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  cancelled: { label: 'ملغي', badgeClass: 'bg-rose-100 text-rose-800 border-rose-200' },
};

export function getCategoryLabel(cat: string): string {
  return CATEGORIES.find((c) => c.id === cat)?.label ?? cat;
}

export function getDefaultCategoryImage(cat: ProductCategory): string {
  return CATEGORIES.find((c) => c.id === cat)?.defaultImage ?? '/images/tools.jpg';
}

export function formatPrice(amount: number): string {
  return `${Number(amount || 0).toLocaleString('en-US')} ₪`;
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('ar-PS', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
