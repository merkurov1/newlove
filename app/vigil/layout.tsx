import type { Metadata } from 'next';
import TempleAnalyticsBeacon from '@/components/temple/TempleAnalyticsBeacon';

const VIGIL_URL =
  'https://www.merkurov.love/vigil';

const VIGIL_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0966.gif';

export const metadata: Metadata = {
  title: 'Vigil — Digital Temple | Merkurov Love',

  description:
    'An angel keeps watch over a candle and lights the shared heart. Vigil is a digital ritual of presence, light, and guardianship inside the Heart & Angel Temple.',

  alternates: {
    canonical: VIGIL_URL,
  },

  openGraph: {
    title: 'Vigil — Digital Temple',

    description:
      'An angel keeps watch over a candle and lights the shared heart. A digital ritual of presence and light.',

    url: VIGIL_URL,

    siteName: 'Merkurov Love',

    images: [
      {
        url: VIGIL_IMAGE,
        width: 800,
        height: 800,
        alt: 'Vigil — an angel, a candle, and the shared heart',
      },
    ],

    locale: 'en_US',

    type: 'website',
  },

  twitter: {
    card: 'summary_large_image',

    title: 'Vigil — Digital Temple',

    description:
      'An angel keeps watch over a candle and lights the shared heart. A digital ritual of presence and light.',

    images: [VIGIL_IMAGE],
  },

  robots: {
    index: true,
    follow: true,
  },
};

export default function VigilLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <TempleAnalyticsBeacon surface="vigil" />
      {children}
    </>
  );
}