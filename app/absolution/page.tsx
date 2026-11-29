import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';
import AbsolutionClient from './AbsolutionClient';

const ABSOLUTION_URL = 'https://www.merkurov.love/absolution';

const ABSOLUTION_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png';

export const metadata: Metadata = templeMetadata('absolution', 'en');

export default function AbsolutionPage() {
  return <AbsolutionClient />;
}