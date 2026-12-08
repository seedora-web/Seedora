import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/contact'],
        disallow: ['/portal/', '/api/'],
      },
    ],
    sitemap: 'https://seedora-ps.com/sitemap.xml',
  };
}
