import type { NextRequest } from 'next/server';
import { redirectLegacySupport } from '@/lib/temple/legacySupportRoute';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return redirectLegacySupport(request);
}
