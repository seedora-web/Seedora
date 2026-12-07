import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import PortalLoginForm from '@/components/PortalLoginForm';
import { getAuthenticatedAdmin, isValidPortalSlug } from '@/lib/admin-auth';

export const metadata: Metadata = {
  title: 'دخول الإدارة | Seedora',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function SecretPortalLoginPage({
  params,
}: {
  params: Promise<{ secret: string }>;
}) {
  const { secret } = await params;

  if (!isValidPortalSlug(secret)) {
    notFound();
  }

  const admin = await getAuthenticatedAdmin();
  if (admin) {
    redirect(`/portal/${secret}`);
  }

  return <PortalLoginForm secretSlug={secret} />;
}
