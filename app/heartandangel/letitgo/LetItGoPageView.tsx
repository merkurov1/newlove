import LetItGoAngel from '@/components/LetItGoAngel';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageEvent } from '@/components/analytics/PageEvent';
import { breadcrumbJsonLd, visualArtworkJsonLd } from '@/lib/structuredData';
import { localizedTemplePath } from '@/lib/i18n/config';
import { TEMPLE_COPY, type TempleLanguage } from '@/lib/i18n/temple';

const LETITGO_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0919.png';

const LETITGO_TITLES: Record<TempleLanguage, string> = {
  en: 'Let It Go',
  ru: 'Отпустить',
  de: 'Loslassen',
};

export default function LetItGoPageView({ lang }: { lang: TempleLanguage }) {
  const copy = TEMPLE_COPY[lang].meta.letitgo;
  const path = localizedTemplePath('letitgo', lang);

  return (
    <>
      <PageEvent
        name="ritual_enter"
        params={{ ritual: 'let_it_go', project: 'heart_angel' }}
      />
      <JsonLd
        data={visualArtworkJsonLd({
          path,
          name: `Heart & Angel — ${LETITGO_TITLES[lang]}`,
          description: copy.description,
          image: LETITGO_IMAGE,
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Heart & Angel', path: '/heartandangel' },
          { name: LETITGO_TITLES[lang], path },
        ])}
      />
      <div className="relative h-[100dvh] w-full overflow-hidden">
        <LetItGoAngel lang={lang} />
      </div>
    </>
  );
}
