import type { Metadata } from 'next';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('absolution', 'ru');

export default function Page() {
  return <AbsolutionClient lang="ru" />;
}
