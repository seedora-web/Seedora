import type { DeliveryRegion, OrderStatus, ProductCategory } from '@/types/database';

export const CATEGORIES: { id: 'all' | ProductCategory; label: string; defaultImage: string }[] = [
  { id: 'all', label: 'الكل', defaultImage: '/images/tools.jpg' },
  { id: 'tools', label: 'أدوات زراعية', defaultImage: '/images/tools.jpg' },
  { id: 'seeds', label: 'بذور', defaultImage: '/images/seeds.jpg' },
  { id: 'fertilizers', label: 'أسمدة ومغذيات', defaultImage: '/images/fertilizers.jpg' },
  { id: 'pesticides', label: 'مبيدات وسموم زراعية', defaultImage: '/images/pesticides.jpg' },
];

export const DELIVERY_REGIONS: { id: DeliveryRegion; label: string; fee: number }[] = [
  { id: 'west_bank', label: 'الضفة', fee: 20 },
  { id: 'jerusalem', label: 'القدس', fee: 30 },
  { id: 'interior', label: 'الداخل', fee: 70 },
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

export function getRegionMeta(region?: string): { id: DeliveryRegion; label: string; fee: number } {
  return DELIVERY_REGIONS.find((r) => r.id === region) ?? DELIVERY_REGIONS[0];
}

export function getRegionLabel(region?: string): string {
  return getRegionMeta(region).label;
}

export function getRegionFee(region?: string): number {
  return getRegionMeta(region).fee;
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
