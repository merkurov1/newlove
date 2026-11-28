import type { Metadata } from 'next';
import VigilExperience from './VigilExperience';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('vigil', 'en');

export default function VigilPage() {
  return <VigilExperience lang="en" />;
}
