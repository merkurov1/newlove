'use client';

import Link from 'next/link';
import { Download, ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import AbsolutionCertificate from '@/components/absolution/AbsolutionCertificate';
import {
  formatCertificateDate,
  type AbsolutionCertificate as Certificate,
} from '@/lib/absolution/certificate';
import {
  downloadCertificateElement,
  isTelegramWebView,
} from '@/lib/absolution/download';
import { TEMPLE_COPY } from '@/lib/i18n/temple';

type Props = {
  certificate: Certificate;
  backHref: string;
};

export default function AbsolutionCertificatePage({
  certificate,
  backHref,
}: Props) {
  const certificateRef = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<
    'idle' | 'saving' | 'shared' | 'downloaded' | 'opened' | 'error'
  >('idle');
  const [telegram, setTelegram] = useState(false);

  const copy = TEMPLE_COPY[certificate.language] || TEMPLE_COPY.en;
  const t = copy.absolution;

  useEffect(() => {
    setTelegram(isTelegramWebView());
  }, []);

  const handleDownload = async () => {
    if (!certificateRef.current || status === 'saving') return;

    setStatus('saving');

    const result = await downloadCertificateElement(
      certificateRef.current,
      `Sanctuary_Absolution_${certificate.certificateNumber}.png`
    );

    setStatus(result === 'failed' ? 'error' : result);
  };

  const openInBrowser = () => {
    window.open(window.location.href, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="min-h-screen bg-[#0c0918] px-5 pb-24 pt-20 text-[#f5f2eb] sm:pt-24">
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-6">
        <div className="flex w-full items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-white/50">
          <Link className="transition-colors hover:text-white/90" href={backHref}>
            ← Back to Temple
          </Link>
          <span>{certificate.certificateNumber}</span>
        </div>

        <AbsolutionCertificate
          ref={certificateRef}
          certificate={certificate}
          showStamp
          className="mx-auto"
        />

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => void handleDownload()}
            disabled={status === 'saving'}
            className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-white transition-colors hover:bg-white/15 disabled:cursor-wait disabled:opacity-60"
            data-testid="certificate-download"
          >
            <Download size={14} aria-hidden="true" />
            {status === 'saving' ? t.saving : t.save}
          </button>

          {telegram && (
            <button
              type="button"
              onClick={openInBrowser}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-white/70 transition-colors hover:text-white"
            >
              <ExternalLink size={14} aria-hidden="true" />
              Open in browser
            </button>
          )}
        </div>

        {status === 'error' && (
          <p className="max-w-sm text-center font-sans text-sm text-red-200" role="alert">
            {t.saveErrorMessage}
          </p>
        )}

        {(status === 'shared' ||
          status === 'downloaded' ||
          status === 'opened') && (
          <p className="max-w-sm text-center font-sans text-xs text-white/50" role="status">
            {formatCertificateDate(certificate.issuedAt, certificate.language)} ·{' '}
            {certificate.certificateNumber}
          </p>
        )}
      </div>
    </div>
  );
}
