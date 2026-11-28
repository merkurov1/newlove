import type { Metadata } from 'next';
import CalmPageView from './CalmPageView';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('calm', 'en');

export default function CalmPage() {
  return <CalmPageView lang="en" />;
}
