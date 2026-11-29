import type { Metadata } from 'next';
import { templeMetadata } from '@/lib/i18n/templeMetadata';

export const metadata: Metadata = templeMetadata('tribute', 'en');

export default function TributeLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}