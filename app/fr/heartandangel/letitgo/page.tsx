import type { Metadata } from 'next';
import LetItGoAngel from '@/components/LetItGoAngel';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('letitgo', 'fr');

export default function Page() {
  return (
    <TempleLocaleProvider language="fr">
      <div className="relative h-[100dvh] w-full overflow-hidden">
        <LetItGoAngel />
      </div>
    </TempleLocaleProvider>
  );
}
