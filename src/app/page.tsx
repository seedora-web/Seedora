import StorefrontClient from '@/components/StorefrontClient';
import { createServerSupabase } from '@/lib/supabase/server';
import type { Product } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let products: Product[] = [];
  let configError: string | null = null;

  try {
    const supabase = await createServerSupabase();
    const { data, error } = await supabase
      .from('products')
      .select('*')
      .eq('is_active', true)
      .order('is_pinned', { ascending: false })
      .order('pin_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      configError = error.message;
    } else {
      products = (data ?? []) as Product[];
    }
  } catch (err) {
    configError = err instanceof Error ? err.message : 'تعذر الاتصال بقاعدة البيانات';
  }

  return <StorefrontClient initialProducts={products} configError={configError} />;
}
