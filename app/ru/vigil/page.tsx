import type { Metadata } from 'next';
import VigilExperience from '@/app/vigil/VigilExperience';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('vigil', 'ru');

export default function Page() {
  return (
    <TempleLocaleProvider language="ru">
      <VigilExperience />
    </TempleLocaleProvider>
  );
}
