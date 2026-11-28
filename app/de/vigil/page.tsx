import type { Metadata } from 'next';
import VigilExperience from '@/app/vigil/VigilExperience';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('vigil', 'de');

export default function Page() {
  return <VigilExperience lang="de" />;
}
