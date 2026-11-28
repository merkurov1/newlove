import type { Metadata } from 'next';
import TempleSupportClient from './TempleSupportClient';
import { templeSupportMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeSupportMetadata('en');

export default function TempleSupportPage() {
  return <TempleSupportClient lang="en" />;
}
