import type { Metadata } from 'next';
import TempleSupportClient from '@/app/temple/support/TempleSupportClient';
import { templeSupportMetadata } from '@/lib/i18n/templeSeo';

export const metadata: Metadata = templeSupportMetadata('de');

export default function Page() {
  return <TempleSupportClient lang="de" />;
}
