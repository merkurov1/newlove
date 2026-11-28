import type { Metadata } from 'next';
import TributeExperience from '@/app/tribute/TributeExperience';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('tribute', 'ru');

export default function Page() {
  return <TributeExperience lang="ru" />;
}
