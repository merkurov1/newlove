/**
 * Shared, dependency-free metadata for the /portfolio PDF download.
 *
 * Keep this module free of pdf-lib/sharp imports: the Save as PDF button is a
 * client component and must not pull the PDF renderer into the browser bundle.
 */

export const PORTFOLIO_PDF_PATH = '/portfolio/pdf';
export const PORTFOLIO_PDF_FILENAME = 'Anton-Merkurov-Selected-Works-2026.pdf';
export const PORTFOLIO_PDF_MIME = 'application/pdf';

export function portfolioPdfContentDisposition(
  filename = PORTFOLIO_PDF_FILENAME,
  disposition: 'attachment' | 'inline' = 'attachment'
): string {
  return `${disposition}; filename="${filename}"`;
}
