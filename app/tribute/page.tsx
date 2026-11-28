import type { Metadata } from 'next';
import TributeExperience from './TributeExperience';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('tribute', 'en');

export default function TributePage() {
  return <TributeExperience lang="en" />;
}
