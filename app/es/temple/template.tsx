'use client';

import { usePathname } from 'next/navigation';
import TemplePageTransition from '@/components/TemplePageTransition';

export default function TempleTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname() || '';

  return (
    <TemplePageTransition routeKey={pathname}>
      {children}
    </TemplePageTransition>
  );
}
