import type { Metadata } from 'next';
import CastClient from '@/app/cast/CastClient';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('cast', 'ru');

export default function Page() {
  return (
    <TempleLocaleProvider language="ru">
      <CastClient />
    </TempleLocaleProvider>
  );
}
