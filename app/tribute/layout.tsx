import type { Metadata } from 'next';

const TRIBUTE_URL =
  'https://www.merkurov.love/tribute';

const TRIBUTE_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png';

export const metadata: Metadata = {
  title: 'Tribute — Digital Temple | Merkurov Love',

  description:
    'Support the Digital Temple with a tribute. Choose an amount and continue to secure checkout, handled by Stripe.',

  alternates: {
    canonical: TRIBUTE_URL,
  },

  openGraph: {
    title: 'Tribute — Digital Temple',

    description:
      'Support the Digital Temple with a tribute. Secure checkout, handled by Stripe.',

    url: TRIBUTE_URL,

    siteName: 'Merkurov Love',

    images: [
      {
        url: TRIBUTE_IMAGE,
        width: 800,
        height: 800,
        alt: 'Tribute — Heart & Angel',
      },
    ],

    locale: 'en_US',

    type: 'website',
  },

  twitter: {
    card: 'summary_large_image',

    title: 'Tribute — Digital Temple',

    description:
      'Support the Digital Temple with a tribute. Secure checkout, handled by Stripe.',

    images: [TRIBUTE_IMAGE],
  },

  robots: {
    index: true,
    follow: true,
  },
};

export default function TributeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}