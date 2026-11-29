import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';
import TempleAnalyticsBeacon from '@/components/temple/TempleAnalyticsBeacon';

const VIGIL_URL =
  'https://www.merkurov.love/vigil';

const VIGIL_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0966.gif';

export const metadata: Metadata = templeMetadata('vigil', 'en');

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