import type { Metadata } from 'next';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('absolution', 'de');

export default function Page() {
  return (
    <TempleLocaleProvider language="de">
      <AbsolutionClient />
    </TempleLocaleProvider>
  );
}
