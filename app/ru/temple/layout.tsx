import TempleAnalyticsBeacon from '@/components/temple/TempleAnalyticsBeacon';

/*
 * Metadata belongs to the page. A layout-level Sanctuary object would be
 * inherited by legacy support redirects and every other child route and could force
 * their URL back to /ru/temple.
 */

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
