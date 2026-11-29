import type { Metadata } from 'next';
import TributeExperience from '@/app/tribute/TributeExperience';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('tribute', 'fr');

export default function Page() {
  return (
    <TempleLocaleProvider language="fr">
      <TributeExperience />
    </TempleLocaleProvider>
  );
}
