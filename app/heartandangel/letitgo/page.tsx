import type { Metadata } from 'next';
import LetItGoPageView from './LetItGoPageView';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('letitgo', 'en');

export default function Page() {
  return <LetItGoPageView lang="en" />;
}
