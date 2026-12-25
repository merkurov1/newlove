import type { Metadata } from 'next';
import Link from 'next/link';
import { Fraunces, Inter, JetBrains_Mono } from 'next/font/google';
import HomeRooms from '@/components/home/HomeRooms';
import { ROOMS } from '@/components/home/rooms';
import styles from '@/components/home/home-rooms.module.css';
import { pageMetadata, ROUTE_COPY } from '@/lib/seo';
import { JsonLd } from '@/components/seo/JsonLd';
import { profilePageJsonLd } from '@/lib/structuredData';
import { loadFlowItemsPage } from '@/lib/flow/items-cash';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['300', '400'],
  style: ['normal', 'italic'],
  variable: '--home-serif',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--home-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--home-mono',
  display: 'swap',
});

const copy = ROUTE_COPY['/'];

export const metadata: Metadata = pageMetadata({
  ...copy,
  path: '/',
  languages: {
    'x-default': '/',
    en: '/',
  },
});

export const revalidate = 300;

async function getHomeFlowItems(): Promise<Record<string, unknown>[]> {
  try {
    const result = await loadFlowItemsPage(5, 0);
    return result.items;
  } catch (error) {
    console.error('[home] Flow unavailable:', error);
    return [];
  }
}

function flowValue(item: Record<string, unknown>, key: string): string {
  const candidate = item[key];
  return typeof candidate === 'string' ? candidate.trim() : '';
}

function flowLine(item: Record<string, unknown>): string {
  const title = flowValue(item, 'title');
  if (title) return title;
  const source =
    flowValue(item, 'bodyText') ||
    flowValue(item, 'bodyExcerpt') ||
    flowValue(item, 'description');
  const words = source.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  return words.slice(0, 18).join(' ') + (words.length > 18 ? '…' : '');
}

function flowDate(item: Record<string, unknown>): string {
  const raw = flowValue(item, 'published_at') || flowValue(item, 'updated_at');
  const date = new Date(raw);
  if (!raw || Number.isNaN(date.getTime())) return '';
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}.${month}`;
}

export default async function Home() {
  const flowItems = await getHomeFlowItems();

  return (
    <>
      <JsonLd
        data={profilePageJsonLd({
          path: '/',
          name: 'Anton Merkurov — official website and archive',
          description: copy.description,
        })}
      />
      <div
        className={`${styles.page} ${fraunces.variable} ${inter.variable} ${jetbrainsMono.variable}`}
      >
        <div className={styles.wrap}>
          <HomeRooms />

          <section id="index" aria-labelledby="home-index-heading">
            <h2 id="home-index-heading" className={styles.sectionTitle}>
              All twelve rooms
            </h2>
            <div className={styles.index}>
              {ROOMS.map((room, index) => {
                const row = (
                  <>
                    <span className={styles.mono}>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className={styles.indexName}>{room.name}</span>
                    <span
                      className={`${styles.mono} ${room.live ? styles.indexNoteLive : ''}`}
                    >
                      {room.live ? '● ' : ''}
                      {room.note}
                    </span>
                    <span className={styles.indexDesc}>{room.description}</span>
                  </>
                );
                return room.external ? (
                  <a
                    key={room.id}
                    href={room.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.indexRow}
                    aria-label={`${room.name} — ${room.description}`}
                  >
                    {row}
                  </a>
                ) : (
                  <Link
                    key={room.id}
                    href={room.href}
                    className={styles.indexRow}
                    aria-label={`${room.name} — ${room.description}`}
                  >
                    {row}
                  </Link>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="home-flow-heading">
            <h2 id="home-flow-heading" className={styles.sectionTitle}>
              Flow{' '}
              <span className={`${styles.mono} ${styles.liveTag}`}>
                <i className={styles.liveDot} aria-hidden="true" />
                LIVE
              </span>
            </h2>
            <div>
              {flowItems.map((item, index) => {
                const slug = flowValue(item, 'slug');
                const line = flowLine(item) || 'Untitled note';
                const row = (
                  <>
                    <span className={`${styles.mono} ${styles.flowDate}`}>
                      {flowDate(item)}
                    </span>
                    <span>{line}</span>
                  </>
                );
                return slug ? (
                  <Link
                    key={flowValue(item, 'id') || slug || index}
                    href={`/flow/${encodeURIComponent(slug)}`}
                    className={styles.flowRow}
                  >
                    {row}
                  </Link>
                ) : (
                  <div key={index} className={styles.flowRow}>
                    {row}
                  </div>
                );
              })}
              <Link href="/flow" className={styles.flowRow}>
                <span className={styles.mono}>ALL NOTES</span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </section>
          {/* The sitewide footer (© year Anton Merkurov / Made with AI)
              is rendered once by the root layout. */}
        </div>
      </div>
    </>
  );
}
