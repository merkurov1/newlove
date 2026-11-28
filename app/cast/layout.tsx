import type { Metadata } from 'next'
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/next';

// Ссылка на твое превью в Supabase
const OG_IMAGE_URL = 'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/cast_og.jpeg'

export const metadata: Metadata = {
  title: 'The Cast — A Reading of the Self | Merkurov Love',
  description: 'Ten questions, one AI reading. Noise, Stone, Void, or Unframed — the Cast is waiting.',
  metadataBase: new URL('https://www.merkurov.love'),
  alternates: { canonical: 'https://www.merkurov.love/cast' },
  openGraph: {
    title: 'The Cast — A Reading of the Self',
    description: 'A direct reading. No flattery. No diagnosis.',
    url: '/cast',
    siteName: 'Merkurov Love',
    locale: 'en_US',
    type: 'website',
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: 'The Cast',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'The Cast — A Reading of the Self',
    description: 'A direct reading. No flattery. No diagnosis.',
    images: [OG_IMAGE_URL],
  },
  robots: {
    index: true,
    follow: true,
  }
}

export default function CastLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      <script
        defer
        src="https://cloud.umami.is/script.js"
        data-website-id="87795d47-f53d-4ef8-8e82-3ee195ea997b"
      ></script>
      <Analytics />
      <SpeedInsights />
      {children}
    </>
  );
}
