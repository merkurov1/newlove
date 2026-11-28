import type { Metadata } from 'next';
import LetItGoPageView from '@/app/heartandangel/letitgo/LetItGoPageView';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('letitgo', 'ru');

export default function Page() {
  return <LetItGoPageView lang="ru" />;
}
