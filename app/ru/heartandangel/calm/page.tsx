import type { Metadata } from 'next';
import HeartPhysics from '@/components/HeartPhysics';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import { templeMetadata } from '@/lib/i18n/templeMetadata';
import { TEMPLE_COPY } from '@/lib/i18n/temple';

export const metadata: Metadata = templeMetadata('calm', 'ru');

const HEART_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png';

const DAEMON_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Daemon.png';

export default function Page() {
  const copy = TEMPLE_COPY.ru.calm;

  return (
    <TempleLocaleProvider language="ru">
      <div
        aria-labelledby="calm-title"
        className="relative h-[100dvh] w-full overflow-hidden"
      >
        <section className="sr-only">
          <h1 id="calm-title">{copy.title}</h1>
          <p>{copy.intro}</p>
        </section>
        <HeartPhysics daemonUrl={DAEMON_IMAGE} heartUrl={HEART_IMAGE} />
      </div>
    </TempleLocaleProvider>
  );
}
