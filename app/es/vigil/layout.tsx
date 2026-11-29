import type { Metadata } from 'next';
import TempleAnalyticsBeacon from '@/components/temple/TempleAnalyticsBeacon';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('vigil', 'es');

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
