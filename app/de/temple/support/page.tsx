import type { Metadata } from 'next';
import TempleSupportClient from '@/app/temple/support/TempleSupportClient';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('support', 'de');

export default function Page() {
  return (
    <TempleLocaleProvider language="de">
      <TempleSupportClient />
    </TempleLocaleProvider>
  );
}
