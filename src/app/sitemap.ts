import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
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
}
