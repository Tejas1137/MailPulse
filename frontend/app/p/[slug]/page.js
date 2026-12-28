import { notFound } from 'next/navigation';
import PublicLandingPageClient from '@/features/landing-pages/components/PublicLandingPageClient';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000/api/v1';

async function fetchPublicLandingPageServer(slug) {
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return null;
  }
  try {
    const res = await fetch(
      `${API_BASE.replace(/\/+$/, '')}/public/landing-pages/${encodeURIComponent(slug)}`,
      { cache: 'no-store' },
    );
    if (!res.ok) return null;
    const json = await res.json();
    return json?.data ?? json ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }) {
  const resolvedParams = await params;
  const slug = typeof resolvedParams?.slug === 'string' ? resolvedParams.slug : '';
  const page = await fetchPublicLandingPageServer(slug);

  if (!page) {
    return {
      title: 'Page Not Found | MailPulse',
      description: 'This landing page is unavailable or unpublished.',
    };
  }

  const title = page.seoTitle || page.socialTitle || 'MailPulse';
  const description = page.seoDescription || undefined;
  const ogTitle = page.socialTitle || title;
  const image = page.socialImageUrl || undefined;

  return {
    title,
    description,
    ...(page.canonicalUrl ? { alternates: { canonical: page.canonicalUrl } } : {}),
    openGraph: {
      title: ogTitle,
      description,
      ...(image ? { images: [{ url: image }] } : {}),
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: ogTitle,
      description,
      ...(image ? { images: [image] } : {}),
    },
  };
}

export default async function PublicLandingPageRoute({ params }) {
  const resolvedParams = await params;
  const slug = typeof resolvedParams?.slug === 'string' ? resolvedParams.slug : '';
  const pageData = await fetchPublicLandingPageServer(slug);

  if (!pageData) {
    notFound();
  }

  return <PublicLandingPageClient slug={slug} pageData={pageData} />;
}
