import type { MetadataRoute } from 'next';
import { createServerSupabase } from '@/lib/supabase/server';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const baseEntries: MetadataRoute.Sitemap = [
    {
      url: 'https://seedora-ps.com',
      lastModified: now,
      changeFrequency: 'daily',
      priority: 1,
    },
    {
      url: 'https://seedora-ps.com/contact',
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
  ];

  try {
    const supabase = await createServerSupabase();
    const { data } = await supabase
      .from('products')
      .select('sku, updated_at')
      .eq('is_active', true);

    const productEntries: MetadataRoute.Sitemap = (data ?? []).map((p) => ({
      url: `https://seedora-ps.com/product/${encodeURIComponent(String(p.sku))}`,
      lastModified: p.updated_at ? new Date(String(p.updated_at)) : now,
      changeFrequency: 'weekly',
      priority: 0.85,
    }));

    return [...baseEntries, ...productEntries];
  } catch {
    return baseEntries;
  }
}
