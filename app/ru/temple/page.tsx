import type { Metadata } from 'next';
import TemplePageView from '@/app/temple/TemplePageView';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = templeMetadata('sanctuary', 'ru');

export default function Page() {
  return <TemplePageView lang="ru" />;
}
