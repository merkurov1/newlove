'use client';

import { useCallback } from 'react';

import { PORTFOLIO_PDF_FILENAME, PORTFOLIO_PDF_PATH } from '@/lib/portfolio/pdf-meta';

function isIosLike(): boolean {
  if (typeof navigator === 'undefined') return false;
  const userAgent = navigator.userAgent || '';
  const iPadOs =
    navigator.platform === 'MacIntel' && typeof navigator.maxTouchPoints === 'number'
      ? navigator.maxTouchPoints > 1
      : false;
  return /iPad|iPhone|iPod/.test(userAgent) || iPadOs;
}

/**
 * One quiet action: request the pre-composed A4 PDF from the public route.
 *
 * The button never opens the browser print dialog. On iOS/iPadOS the PDF is
 * opened in a new tab so Safari's PDF viewer and Share > Save to Files remain
 * available; elsewhere it downloads with the response's attachment filename.
 */
export default function SaveAsPdfButton() {
  const handleSave = useCallback(() => {
    const ios = isIosLike();
    const anchor = document.createElement('a');
    // iOS opens the inline PDF viewer so Share > Save to Files is available.
    // Other browsers receive the attachment disposition and download it.
    anchor.href = ios ? `${PORTFOLIO_PDF_PATH}?inline=1` : PORTFOLIO_PDF_PATH;
    anchor.rel = 'noopener noreferrer';
    anchor.download = PORTFOLIO_PDF_FILENAME;

    if (ios) {
      // An attachment response would leave iOS users in a download manager.
      // A new tab opens the PDF viewer, where the system Share sheet can save
      // the file. The download attribute is ignored by iOS in this case.
      anchor.target = '_blank';
      anchor.removeAttribute('download');
    }

    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }, []);

  return (
    <button
      type="button"
      onClick={handleSave}
      className="portfolio-save-pdf"
      aria-label="Save this portfolio as a PDF"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path
          d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M7 13h10v7H7z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>Save as PDF</span>
    </button>
  );
}
