import type { Metadata } from 'next';
import TributeExperience from '@/app/tribute/TributeExperience';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('tribute', 'ru');

export default function Page() {
  return (
    <TempleLocaleProvider language="ru">
      <TributeExperience />
    </TempleLocaleProvider>
  );
}
