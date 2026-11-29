import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';
import AbsolutionClient from './AbsolutionClient';

export const metadata: Metadata = templeMetadata('absolution', 'en');

export default function AbsolutionPage() {
  return <AbsolutionClient />;
}