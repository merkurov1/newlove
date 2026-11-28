import type { Metadata } from 'next';
import CalmPageView from '@/app/heartandangel/calm/CalmPageView';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('calm', 'ru');

export default function Page() {
  return <CalmPageView lang="ru" />;
}
