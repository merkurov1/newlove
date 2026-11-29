import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

const TRIBUTE_URL =
  'https://www.merkurov.love/tribute';

const TRIBUTE_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png';

export const metadata: Metadata = templeMetadata('tribute', 'en');

export default function TributeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}