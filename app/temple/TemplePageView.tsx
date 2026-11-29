import TempleClient from './TempleClient';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import type { TempleLanguage } from '@/lib/i18n/config';

/**
 * The Sanctuary is one implementation for every locale. Only the provider and
 * the server-read feed differ between /temple, /ru/temple, /de/temple and the
 * FR/ES trees.
 *
 * The public feed is intentionally not awaited during SSR. A degraded Supabase
 * project must never block the page: the client hook loads `/api/temple_logs`
 * with its own TTL, retry and last-known-good browser cache.
 */
export default function TemplePageView({
  lang = 'en',
}: {
  lang?: TempleLanguage;
}) {
  return (
    <TempleLocaleProvider language={lang}>
      <TempleClient initialFeed={null} />
    </TempleLocaleProvider>
  );
}
