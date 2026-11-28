import type { Metadata } from 'next';
import TempleSupportClient from './TempleSupportClient';

const SUPPORT_URL = 'https://www.merkurov.love/temple/support';

export const metadata: Metadata = {
  title: 'Support the Temple — The Sanctuary | Merkurov Love',
  description:
    'Choose an amount and continue to secure checkout. Payment is handled by Stripe.',
  alternates: {
    canonical: SUPPORT_URL,
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default function TempleSupportPage() {
  return <TempleSupportClient />;
}
