import type { Metadata } from 'next';
import HeartAndAngelHub from '@/components/HeartAndAngelHub';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageEvent } from '@/components/analytics/PageEvent';
import { pageMetadata, ROUTE_COPY } from '@/lib/seo';
import { getLatestStrip } from '@/lib/heartandangel/strips';
import { getLatestVideo } from '@/lib/heartandangel/videos';
import {
  breadcrumbJsonLd,
  collectionPageJsonLd,
  visualArtworkJsonLd,
} from '@/lib/structuredData';

const copy = ROUTE_COPY['/heartandangel'];

const works = [
  {
    path: '/heartandangel/world',
    name: 'Heart & Angel — World',
    description:
      'An eternal digital landscape where time flows, angels and demons coexist, and ambient music fills the air.',
    image:
      'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/heartandangel/World.png',
  },
  {
    path: '/heartandangel/calm',
    name: 'Heart & Angel — Keep Calm',
    description:
      'An interactive ritual for slowing down, breathing, and steadying a fragile heart.',
    image:
      'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png',
  },
  {
    path: '/heartandangel/letitgo',
    name: 'Heart & Angel — Let It Go',
    description:
      'An interactive ritual for releasing a burden into the sky within the Heart & Angel world.',
    image:
      'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0919.png',
  },
];

export const metadata: Metadata = pageMetadata({
  ...copy,
  path: '/heartandangel',
  languages: {
    'x-default': '/heartandangel',
    en: '/heartandangel',
  },
});

export const revalidate = 1800;

function dateLabel(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default async function HeartAndAngelPage() {
  const [latestStrip, latestVideo] = await Promise.all([
    getLatestStrip().catch(() => null),
    getLatestVideo().catch(() => null),
  ]);
  return (
    <>
      <PageEvent
        name="project_view"
        params={{ project: 'heart_angel', section: 'heart_and_angel' }}
      />
      <JsonLd
        data={collectionPageJsonLd({
          path: '/heartandangel',
          name: 'Heart & Angel — A Living Digital Mythology',
          description: copy.description,
          items: works.map((work) => ({ name: work.name, url: work.path })),
        })}
      />
      {works.map((work) => (
        <JsonLd
          key={work.path}
          data={visualArtworkJsonLd({
            path: work.path,
            name: work.name,
            description: work.description,
            image: work.image,
          })}
        />
      ))}
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Heart & Angel', path: '/heartandangel' },
        ])}
      />
      <HeartAndAngelHub
        latest={{
          strip: latestStrip
            ? {
                title: latestStrip.title,
                slug: latestStrip.slug,
                dateLabel: dateLabel(latestStrip.publishedAt),
              }
            : null,
          video: latestVideo
            ? {
                title: latestVideo.title,
                dateLabel: dateLabel(latestVideo.publishedAt),
              }
            : null,
        }}
      />
    </>
  );
}
