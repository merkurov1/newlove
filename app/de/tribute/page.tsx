import type { Metadata } from 'next';
import TributeExperience from '@/app/tribute/TributeExperience';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('tribute', 'de');

export default function Page() {
  return <TributeExperience lang="de" />;
}
