import type { Metadata } from 'next';
import AbsolutionClient from './AbsolutionClient';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('absolution', 'en');

export default function AbsolutionPage() {
  return <AbsolutionClient lang="en" />;
}
