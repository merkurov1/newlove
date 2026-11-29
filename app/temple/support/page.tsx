import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';
import TempleSupportClient from './TempleSupportClient';

export const metadata: Metadata = templeMetadata('support', 'en');

export default function TempleSupportPage() {
  return <TempleSupportClient />;
}
