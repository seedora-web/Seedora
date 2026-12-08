import type { Metadata, Viewport } from 'next';
import './globals.css';
import MetaPixel from '@/components/MetaPixel';

export const metadata: Metadata = {
  metadataBase: new URL('https://seedora-ps.com'),
  title: {
    default: 'Seedora | متجر سيدورا للمستلزمات الزراعية في فلسطين',
    template: '%s | Seedora',
  },
  description:
    'متجر Seedora (سيدورا) الإلكتروني للمستلزمات الزراعية في فلسطين: أدوات زراعية احترافية، بذور هجين وبلدية، أسمدة متوازنة وعضوية، ومبيدات معتمدة مع توصيل للضفة والقدس والداخل.',
  keywords: [
    'Seedora',
    'سيدورا',
    'متجر زراعي فلسطين',
    'مستلزمات زراعية',
    'بذور زراعية',
    'أسمدة زراعية',
    'مبيدات زراعية',
    'أدوات زراعية',
    'زراعة فلسطين',
  ],
  alternates: {
    canonical: 'https://seedora-ps.com',
  },
  openGraph: {
    type: 'website',
    locale: 'ar_PS',
    url: 'https://seedora-ps.com',
    siteName: 'Seedora | متجر سيدورا الزراعي',
    title: 'Seedora | متجر سيدورا للمستلزمات الزراعية في فلسطين',
    description:
      'أدوات زراعية، بذور، أسمدة، ومبيدات معتمدة مع توصيل للضفة والقدس والداخل واستشارة فورية مع الإدارة.',
    images: [
      {
        url: '/images/hero.jpg',
        width: 960,
        height: 540,
        alt: 'Seedora Agricultural Store',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Seedora | متجر سيدورا للمستلزمات الزراعية',
    description: 'أدوات زراعية، بذور، أسمدة، ومبيدات معتمدة في فلسطين.',
    images: ['/images/hero.jpg'],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#034f33',
};

const storeJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Store',
  name: 'Seedora - متجر سيدورا للمستلزمات الزراعية',
  url: 'https://seedora-ps.com',
  logo: 'https://seedora-ps.com/seedora-logo.png',
  image: 'https://seedora-ps.com/images/hero.jpg',
  telephone: '+972-59-841-0032',
  email: 'support@seedora-ps.com',
  priceRange: '₪',
  areaServed: ['الضفة الغربية', 'القدس', 'الداخل'],
  description:
    'متجر متخصص في بيع الأدوات الزراعية والبذور والأسمدة والمبيدات المعتمدة في فلسطين.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(storeJsonLd) }}
        />
      </head>
      <body className="font-sans min-h-[100dvh] flex flex-col antialiased">
        <MetaPixel />
        {children}
      </body>
    </html>
  );
}
