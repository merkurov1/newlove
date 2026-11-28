import type { Metadata } from 'next';
import CastClient from './CastClient';
import { templeMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeMetadata('cast', 'en');

export default function CastPage() {
  return <CastClient lang="en" />;
}
