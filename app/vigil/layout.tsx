import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';
import TempleAnalyticsBeacon from '@/components/temple/TempleAnalyticsBeacon';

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