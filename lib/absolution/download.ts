export type CertificateDownloadResult =
  | 'shared'
  | 'downloaded'
  | 'opened'
  | 'failed';

type ShareNavigator = Navigator & {
  canShare?: (data: ShareData) => boolean;
  share?: (data: ShareData) => Promise<void>;
};

export function isTelegramWebView(): boolean {
  if (typeof window === 'undefined') return false;

  return Boolean(
    (window as unknown as { Telegram?: { WebApp?: unknown } }).Telegram?.WebApp
  );
}

function triggerAnchorDownload(url: string, fileName: string): void {
  const link = document.createElement('a');

  link.download = fileName;
  link.href = url;
  link.rel = 'noopener';
  link.style.display = 'none';

  document.body.appendChild(link);
  link.click();
  link.remove();
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  if (typeof canvas.toBlob !== 'function') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 1);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Captures the rendered certificate and gives it to the best available save
 * path:
 *
 * 1. native share sheet with a real PNG file (iOS Safari, Telegram WebView);
 * 2. a normal anchor download with a Blob URL;
 * 3. a data URL fallback for old browsers whose canvas lacks `toBlob`.
 *
 * The function never depends on React state from the ceremony. The profile
 * certificate page can call it after a refresh, and the ceremony can call it
 * immediately after the stamp reveal.
 */
export async function downloadCertificateElement(
  element: HTMLElement,
  fileName: string
): Promise<CertificateDownloadResult> {
  try {
    const { default: html2canvas } = await import('html2canvas');
    const canvas = await html2canvas(element, {
      scale: 2,
      backgroundColor: '#0c0918',
      logging: false,
      useCORS: true,
      allowTaint: true,
      imageTimeout: 15000,
    });

    const blob = await canvasToBlob(canvas);
    const nav = navigator as ShareNavigator;

    if (blob && typeof File !== 'undefined' && nav.share) {
      const file = new File([blob], fileName, { type: 'image/png' });
      const shareData: ShareData = {
        files: [file],
        title: 'Absolution certificate',
        text: 'Sanctuary of Light · Absolution',
      };

      if (!nav.canShare || nav.canShare(shareData)) {
        try {
          await nav.share(shareData);
          return 'shared';
        } catch {
          // A dismissed share sheet is not a failed ceremony. Continue with
          // the download path instead of showing a save error.
        }
      }
    }

    if (blob) {
      const url = URL.createObjectURL(blob);

      triggerAnchorDownload(url, fileName);
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);

      return 'downloaded';
    }

    triggerAnchorDownload(canvas.toDataURL('image/png', 1), fileName);

    return 'downloaded';
  } catch (error) {
    console.error('Failed to save absolution certificate:', error);
    return 'failed';
  }
}
