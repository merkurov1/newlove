import { buildPortfolioPdf } from '@/lib/portfolio/pdf';
import { portfolioPdfContentDisposition, PORTFOLIO_PDF_MIME } from '@/lib/portfolio/pdf-meta';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Public, read-only PDF edition of /portfolio.
 *
 * The route uses only the public editorial content in lib/portfolio/content.ts
 * and the public Supabase Storage originals. It never reads a database, a
 * secret or the current session. The response is a real PDF file so Safari on
 * iPad can open/share it without the desktop print dialog.
 */
export async function GET(request?: Request): Promise<Response> {
  const inline = request ? new URL(request.url).searchParams.get('inline') === '1' : false;

  try {
    const result = await buildPortfolioPdf();
    const body = Buffer.from(result.bytes);

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': PORTFOLIO_PDF_MIME,
        'Content-Disposition': portfolioPdfContentDisposition(
          result.filename,
          inline ? 'inline' : 'attachment'
        ),
        'Content-Length': String(body.byteLength),
        'Cache-Control':
          result.images.failed.length === 0
            ? 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400'
            : 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex',
      },
    });
  } catch (error) {
    // Keep the public error surface small and never echo upstream URLs or
    // response bodies, which could contain storage-provider details.
    console.error(
      '[portfolio/pdf] generation failed:',
      error instanceof Error ? error.message : 'unknown error'
    );

    return new Response('The PDF edition is temporarily unavailable. Please try again.', {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}
