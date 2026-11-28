import HeartPhysics from '@/components/HeartPhysics';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageEvent } from '@/components/analytics/PageEvent';
import { breadcrumbJsonLd, visualArtworkJsonLd } from '@/lib/structuredData';
import { localizedTemplePath } from '@/lib/i18n/config';
import { TEMPLE_COPY, type TempleLanguage } from '@/lib/i18n/temple';

const DAEMON_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Daemon.png';

const HEART_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png';

const CALM_TITLES: Record<TempleLanguage, string> = {
  en: 'Keep Calm',
  ru: 'Покой',
  de: 'Ruhe bewahren',
};

const CALM_BODIES: Record<TempleLanguage, string> = {
  en: 'Hold the heart gently, breathe and find a moment of calm inside the Heart & Angel world.',
  ru: 'Бережно удерживайте сердце, дышите и найдите мгновение покоя в мире Heart & Angel.',
  de: 'Halten Sie das Herz behutsam, atmen Sie und finden Sie einen Augenblick der Ruhe in der Welt von Heart & Angel.',
};

export default function CalmPageView({ lang }: { lang: TempleLanguage }) {
  const copy = TEMPLE_COPY[lang].meta.calm;
  const path = localizedTemplePath('calm', lang);

  return (
    <>
      <PageEvent
        name="ritual_enter"
        params={{ ritual: 'keep_calm', project: 'heart_angel' }}
      />
      <JsonLd
        data={visualArtworkJsonLd({
          path,
          name: `Heart & Angel — ${CALM_TITLES[lang]}`,
          description: copy.description,
          image: HEART_IMAGE,
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Heart & Angel', path: '/heartandangel' },
          { name: CALM_TITLES[lang], path },
        ])}
      />
      <div
        aria-labelledby="calm-title"
        className="relative h-[100dvh] w-full overflow-hidden"
      >
        <section className="sr-only">
          <h1 id="calm-title">{CALM_TITLES[lang]}</h1>
          <p>{CALM_BODIES[lang]}</p>
        </section>

        <HeartPhysics daemonUrl={DAEMON_IMAGE} heartUrl={HEART_IMAGE} lang={lang} />
      </div>
    </>
  );
}
