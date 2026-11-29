// app/temple/page.tsx

import type { Metadata } from 'next';
import TemplePageView from './TemplePageView';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = templeMetadata('sanctuary', 'en');

export default function TemplePage() {
  return <TemplePageView lang="en" />;
}
