import TempleClient from './TempleClient';
import { getServerSupabaseClient } from '@/lib/serverAuth';
import { resolveTempleFeed } from '@/lib/temple/feed.server';
import type { TempleFeedPayload } from '@/lib/temple/feed';
import type { TempleLanguage } from '@/lib/i18n/temple';

export default async function TemplePageView({
  lang,
}: {
  lang: TempleLanguage;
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

  return <TempleClient initialFeed={initialFeed} lang={lang} />;
}
