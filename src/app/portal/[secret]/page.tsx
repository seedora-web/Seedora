import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import AdminDashboardClient from '@/components/AdminDashboardClient';
import { getAuthenticatedAdmin, isValidPortalSlug } from '@/lib/admin-auth';
import { createAdminSupabase } from '@/lib/supabase/admin';
import type { ChatSession, Order, Product } from '@/types/database';

export const metadata: Metadata = {
  title: 'لوحة إدارة Seedora',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function SecretPortalPage({
  params,
}: {
  params: Promise<{ secret: string }>;
}) {
  const { secret } = await params;

  if (!isValidPortalSlug(secret)) {
    notFound();
  }

  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    redirect(`/portal/${secret}/login`);
  }

  const supabase = createAdminSupabase();
  const [{ data: products }, { data: orders }, { data: chats }] = await Promise.all([
    supabase.from('products').select('*').order('is_pinned', { ascending: false }).order('pin_order', { ascending: true }).order('created_at', { ascending: false }),
    supabase.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }),
    supabase.from('chat_sessions').select('*').order('last_message_at', { ascending: false }),
  ]);

  return (
    <AdminDashboardClient
      adminEmail={admin.email}
      secretSlug={secret}
      initialProducts={(products ?? []) as Product[]}
      initialOrders={(orders ?? []) as Order[]}
      initialChats={(chats ?? []) as ChatSession[]}
    />
  );
}
