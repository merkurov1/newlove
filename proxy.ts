import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import type { CookieOptions } from '@supabase/ssr';
import { needsAuthRefresh } from '@/lib/auth/routeProtection';
import { canonicalHostRedirect } from '@/lib/seo/canonicalHost';
import { DEFAULT_LANGUAGE, languageFromPath } from '@/lib/i18n/config';

type CookieToSet = {
  name: string;
  value: string;
  options?: CookieOptions;
};

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  // The root layout reads this header to render the correct <html lang> and
  // dir in the server response. It is derived only from the real URL prefix.
  request.headers.set('x-path-locale', languageFromPath(pathname));
  request.headers.set('x-default-locale', DEFAULT_LANGUAGE);

  // Single canonical origin. This is enforced here as well as in
  // next.config.js because production currently answers the apex host with
  // HTTP 200 instead of the configured 308.
  const hostRedirect = canonicalHostRedirect(
    request.nextUrl,
    request.headers.get('host')
  );
  if (hostRedirect) {
    return NextResponse.redirect(hostRedirect, 308);
  }

  // Markdown twins: /path.md and `Accept: text/markdown` are served by the
  // /api/markdown converter. The internal header prevents a fetch loop.
  const wantsMarkdown =
    pathname.endsWith('.md') ||
    (request.headers.get('accept') || '').includes('text/markdown');

  if (
    wantsMarkdown &&
    !pathname.startsWith('/api') &&
    !pathname.startsWith('/_next') &&
    !request.headers.get('x-md-internal')
  ) {
    const target = pathname.endsWith('.md') ? pathname.slice(0, -3) || '/' : pathname;
    const url = request.nextUrl.clone();
    url.pathname = '/api/markdown';
    url.search = '';
    url.searchParams.set('path', target);
    if (searchParams.toString()) url.searchParams.set('query', searchParams.toString());
    return NextResponse.rewrite(url);
  }

  // Public pages do not use the cookie session. Avoid an Auth round-trip on
  // every page view; protected routes still refresh exactly as before.
  if (!needsAuthRefresh(pathname)) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },

        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          supabaseResponse = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });
        },
      },
    },
  );

  await supabase.auth.getClaims();

  return supabaseResponse;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|api|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|xml|txt)$).*)',
  ],
};
