import type { Metadata, Viewport } from 'next';
import { Cairo } from 'next/font/google';
import './globals.css';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-cairo',
});

export const metadata: Metadata = {
  title: 'Seedora | متجر سيدورا للمستلزمات الزراعية',
  description: 'متجر سيدورا المتخصص في بيع الأدوات الزراعية، البذور، الأسمدة، والمبيدات المعتمدة مع استشارة ودردشة مباشرة.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#034f33',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl" className={cairo.variable}>
      <body className="font-sans min-h-[100dvh] flex flex-col antialiased">{children}</body>
    </html>
  );
}
