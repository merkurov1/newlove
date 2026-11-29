import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';
import CastClient from './CastClient';

export const metadata: Metadata = templeMetadata('cast', 'en');

export default function CastPage() {
  return <CastClient />;
}