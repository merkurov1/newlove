import type { Metadata } from 'next';
import CastClient from '@/app/cast/CastClient';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('cast', 'ru');

export default function Page() {
  return <CastClient lang="ru" />;
}
