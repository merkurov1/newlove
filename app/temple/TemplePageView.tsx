import TempleClient from './TempleClient';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import type { TempleLanguage } from '@/lib/i18n/config';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { resolveTempleFeed } from '@/lib/temple/feed.server';
import type { TempleFeedPayload } from '@/lib/temple/feed';

/**
 * The Sanctuary is one implementation for every locale. Only the provider and
 * the server-read feed differ between /temple, /ru/temple, /de/temple and the
 * FR/ES trees.
 */
export default async function TemplePageView({
  lang = 'en',
}: {
  lang?: TempleLanguage;
}) {
  let initialFeed: TempleFeedPayload | null = null;

  try {
    const result = await resolveTempleFeed({
      getClient: () => getServerSupabaseClient({ useServiceRole: true }),
    });

    initialFeed = result.payload;
  } catch (error) {
    // The client hook retries and falls back to its last known good browser
    // snapshot. A server read failure must not take down the Temple.
    console.error('[temple] initial feed unavailable:', error);
  }

  return (
    <TempleLocaleProvider language={lang}>
      <TempleClient initialFeed={initialFeed} />
    </TempleLocaleProvider>
  );
}
