import TempleAnalyticsBeacon from '@/components/temple/TempleAnalyticsBeacon';

/*
 * Route metadata belongs to each page. A layout-level Sanctuary object would
 * be inherited by legacy support redirects and other child routes and could force
 * their URL back to /temple.
 */

export default function TempleLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TempleAnalyticsBeacon surface="temple" />
      {children}
    </>
  );
}
