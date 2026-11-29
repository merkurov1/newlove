import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';
import TempleSupportClient from './TempleSupportClient';

const SUPPORT_URL = 'https://www.merkurov.love/temple/support';

export const metadata: Metadata = templeMetadata('support', 'en');

export default function TempleSupportPage() {
  return <TempleSupportClient />;
}
