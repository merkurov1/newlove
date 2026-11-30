'use client';

import Image from 'next/image';
import { forwardRef } from 'react';

import styles from '@/app/absolution/absolution.module.css';
import {
  burdenLabel,
  formatCertificateDate,
  type AbsolutionCertificate,
} from '@/lib/absolution/certificate';
import { TEMPLE_COPY } from '@/lib/i18n/temple';

export const ABSOLUTION_STAMP_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png';

export const ABSOLUTION_HEART_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png';

type Props = {
  certificate: AbsolutionCertificate;
  showStamp?: boolean;
  className?: string;
};

/**
 * The versioned certificate document.
 *
 * It renders only from the stored record: issue date, ticket number, name,
 * burden key, language and design version. The ceremony and the profile
 * certificate page share this component, so a saved indulgence is always
 * reproducible after the original ritual unmounted.
 */
const AbsolutionCertificate = forwardRef<HTMLDivElement, Props>(
  function AbsolutionCertificate(
    { certificate, showStamp = true, className = '' },
    ref
  ) {
    const copy = TEMPLE_COPY[certificate.language] || TEMPLE_COPY.en;
    const t = copy.absolution;
    const date = formatCertificateDate(
      certificate.issuedAt,
      certificate.language
    );
    const burden = burdenLabel(copy, certificate.burdenKey);

    return (
      <div
        ref={ref}
        data-testid="absolution-certificate"
        data-material="night-vellum"
        data-certificate-design={certificate.designVersion}
        className={`${styles.certificate} ${className}`.trim()}
      >
        <span
          aria-hidden="true"
          className={`${styles.corner} ${styles.cornerTopLeft}`}
        />
        <span
          aria-hidden="true"
          className={`${styles.corner} ${styles.cornerTopRight}`}
        />
        <span
          aria-hidden="true"
          className={`${styles.corner} ${styles.cornerBottomLeft}`}
        />
        <span
          aria-hidden="true"
          className={`${styles.corner} ${styles.cornerBottomRight}`}
        />
        <span aria-hidden="true" className={styles.charterGrain} />

        <div className={styles.certificateInner}>
          <div className={styles.register}>
            <div className={styles.registerItem}>
              <span className={styles.registerLabel}>{t.issueDate}</span>
              <span className={styles.registerValue}>{date}</span>
            </div>

            <div
              className={`${styles.registerItem} ${styles.registerItemEnd}`}
            >
              <span className={styles.registerLabel}>{t.issueId}</span>
              <span
                className={styles.registerValue}
                data-testid="absolution-certificate-number"
              >
                #{certificate.certificateNumber}
              </span>
            </div>
          </div>

          <header className={styles.certificateHead}>
            <div className={styles.certificateCrest}>
              <Image
                data-testid="absolution-certificate-heart"
                src={ABSOLUTION_HEART_IMAGE}
                alt={t.heartAlt}
                width={96}
                height={96}
                crossOrigin="anonymous"
                className={styles.certificateHeart}
              />
            </div>

            <p className={styles.charterKicker} aria-hidden="true">
              Indulgentia
            </p>

            <h2 className={styles.certificateTitle}>{t.receiptHeader}</h2>

            <p className={styles.certificateLabel}>{t.certificateLabel}</p>
          </header>

          <div className={styles.charterDivider} aria-hidden="true">
            <span className={styles.dividerMark}>✦</span>
          </div>

          <p className={styles.charterPreamble}>{t.charterPreamble}</p>

          <div className={styles.charterBody}>
            <div>
              <p className={styles.certificateTerm}>{t.pilgrim}</p>
              <p className={styles.certificateName}>
                {certificate.pilgrimName}
              </p>
            </div>

            <div>
              <p className={styles.certificateTerm}>{t.releasedBurden}</p>
              <p className={styles.certificateBurden}>{burden}</p>
            </div>

            <div className={styles.charterVerdict}>
              <div>
                <p className={styles.certificateTerm}>{t.balance}</p>
                <p className={styles.certificateClear}>{t.clear}</p>
              </div>

              <span className={styles.verdictAbsolved}>{t.absolved}</span>
            </div>
          </div>

          <footer className={styles.certificateFooter}>
            <p className={styles.certificateQuote}>
              <span className={styles.quoteMark} aria-hidden="true">
                &ldquo;
              </span>
              {t.receiptFooter}
              <span className={styles.quoteMark} aria-hidden="true">
                &rdquo;
              </span>
            </p>

            <p className={styles.certificateSignature}>{t.signature}</p>
          </footer>

          <div className={styles.sealRow}>
            <span className={styles.sealRule} aria-hidden="true" />

            <div className={styles.sealStage}>
              <div
                data-testid="absolution-stamp"
                data-visible={showStamp ? 'true' : 'false'}
                className={styles.seal}
              >
                <Image
                  data-testid="absolution-stamp-image"
                  src={ABSOLUTION_STAMP_IMAGE}
                  alt=""
                  width={480}
                  height={640}
                  crossOrigin="anonymous"
                  className={styles.sealImage}
                />
              </div>
            </div>

            <span className={styles.sealRule} aria-hidden="true" />
          </div>

          <p
            className={styles.sealLegend}
            data-visible={showStamp ? 'true' : 'false'}
          >
            {t.charterSealLegend}
          </p>
        </div>
      </div>
    );
  }
);

export default AbsolutionCertificate;
