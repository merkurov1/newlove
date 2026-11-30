import { NextResponse, type NextRequest } from 'next/server';
import { buildTempleSupportRedirect } from './legacySupportRedirect';

/**
 * Shared handler for the legacy `/temple/support` aliases.
 *
 * A route handler (not a page) guarantees the old URL is a real HTTP redirect
 * in every environment and that nothing is rendered or indexed at the alias.
 */
export function redirectLegacySupport(request: NextRequest): NextResponse {
  const url = new URL(request.url);
  const target = buildTempleSupportRedirect(url.pathname, url.search);

  return NextResponse.redirect(new URL(target, url.origin), 308);
}
