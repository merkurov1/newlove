import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';
import LetItGoAngel from '@/components/LetItGoAngel';
import { JsonLd } from '@/components/seo/JsonLd';
import { PageEvent } from '@/components/analytics/PageEvent';
import { breadcrumbJsonLd, visualArtworkJsonLd } from '@/lib/structuredData';

export const metadata: Metadata = templeMetadata('letitgo', 'en');

const LETITGO_DESCRIPTION =
  'Let It Go is an interactive ritual for releasing a burden into the sky within the Heart & Angel world.';

export default function Page() {
  return (
    <>
      <PageEvent
        name="ritual_enter"
        params={{ ritual: 'let_it_go', project: 'heart_angel' }}
      />
      <JsonLd
        data={visualArtworkJsonLd({
          path: '/heartandangel/letitgo',
          name: 'Heart & Angel — Let It Go',
          description: LETITGO_DESCRIPTION,
          image:
            'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0919.png',
        })}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Heart & Angel', path: '/heartandangel' },
          { name: 'Let It Go', path: '/heartandangel/letitgo' },
        ])}
      />
      <div className="relative h-[100dvh] w-full overflow-hidden">
        <LetItGoAngel />
      </div>
    </>
  );
}
