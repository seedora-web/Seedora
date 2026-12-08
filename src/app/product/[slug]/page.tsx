import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ProductDetailClient from '@/components/ProductDetailClient';
import { formatPrice, getCategoryLabel } from '@/lib/constants';
import { isUuid } from '@/lib/security';
import { createServerSupabase } from '@/lib/supabase/server';
import type { Product } from '@/types/database';

export const dynamic = 'force-dynamic';

async function fetchProductBySlug(rawSlug: string): Promise<Product | null> {
  const slug = decodeURIComponent(rawSlug).trim();
  if (!slug || slug.length > 120) return null;

  const supabase = await createServerSupabase();
  if (isUuid(slug)) {
    const { data } = await supabase
      .from('products')
      .select('*')
      .eq('id', slug)
      .eq('is_active', true)
      .maybeSingle();
    return (data as Product) ?? null;
  }

  const { data } = await supabase
    .from('products')
    .select('*')
    .ilike('sku', slug)
    .eq('is_active', true)
    .maybeSingle();
  return (data as Product) ?? null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await fetchProductBySlug(slug);
  if (!product) {
    return { title: 'الصنف غير موجود' };
  }

  const priceText = formatPrice(product.price);
  const title = `${product.name} — ${priceText}`;
  const description =
    product.description?.slice(0, 155) ||
    `اطلب ${product.name} (${getCategoryLabel(product.category)}) بسعر ${priceText} من متجر Seedora مع توصيل للضفة والقدس والداخل.`;
  const imgUrl = product.image_url?.startsWith('http')
    ? product.image_url
    : `https://seedora-ps.com${product.image_url || '/images/hero.jpg'}`;
  const canonicalUrl = `https://seedora-ps.com/product/${encodeURIComponent(product.sku)}`;

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      type: 'website',
      locale: 'ar_PS',
      url: canonicalUrl,
      siteName: 'Seedora | متجر سيدورا الزراعي',
      title,
      description,
      images: [{ url: imgUrl, alt: product.name }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imgUrl],
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await fetchProductBySlug(slug);
  if (!product) {
    notFound();
  }

  // Fetch up to 4 related products in the same category
  const supabase = await createServerSupabase();
  const { data: related } = await supabase
    .from('products')
    .select('*')
    .eq('is_active', true)
    .eq('category', product.category)
    .neq('id', product.id)
    .order('is_pinned', { ascending: false })
    .order('pin_order', { ascending: true })
    .limit(4);

  return (
    <ProductDetailClient
      product={product}
      relatedProducts={(related ?? []) as Product[]}
    />
  );
}
