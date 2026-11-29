import type { Metadata } from 'next';
import TempleAnalyticsBeacon from '@/components/temple/TempleAnalyticsBeacon';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('sanctuary', 'de');

export default function TempleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <TempleAnalyticsBeacon surface="temple" />
      {children}
    </>
  );
}
