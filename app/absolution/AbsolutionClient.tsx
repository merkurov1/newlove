'use client';

import React, { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import { RotateCcw, Download } from 'lucide-react';

import TempleTopBar from '@/components/TempleTopBar';
import { useAuth } from '@/components/AuthContext';
import useTempleIdentity from '@/hooks/useTempleIdentity';
import { logTempleEvent } from '@/lib/templeLogger';

import { useTempleLocale } from '@/components/temple/TempleLocaleProvider';
import { TEMPLE_DATE_LOCALES } from '@/lib/i18n/config';

import styles from './absolution.module.css';

const STAMP_DELAY = 1200;

const STAMP_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/IMG_0947.png';

const HEART_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png';

/**
 * html2canvas needs a literal vellum colour for the exported canvas; this is
 * the same value as the shared `--charter-surface` certificate token.
 */
const CERTIFICATE_EXPORT_BACKGROUND = '#0c0918';

export type AbsolutionVariant = 'page' | 'modal';

export default function AbsolutionClient({
  variant = 'page',
}: {
  variant?: AbsolutionVariant;
}) {
  const { user, profile } = useAuth();
  const identity = useTempleIdentity();
  const { copy, language } = useTempleLocale();
  const t = copy.absolution;
  const isModal = variant === 'modal';

  const [step, setStep] = useState<
    'confess' | 'processing' | 'receipt'
  >('confess');

  const [name, setName] = useState('');
  const [sinKey, setSinKey] =
    useState<string>('doomscroll');

  const [ticketId, setTicketId] = useState('');

  const [showStamp, setShowStamp] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [traceStatus, setTraceStatus] = useState<'idle' | 'saved' | 'failed'>('idle');

  const receiptRef = useRef<HTMLDivElement | null>(null);
  const completionTimerRef = useRef<number | null>(null);
  const stampTimerRef = useRef<number | null>(null);
  const activeRef = useRef(true);

  const sinText =
    t.burdenOptions[sinKey as keyof typeof t.burdenOptions];

  useEffect(() => {
    activeRef.current = true;

    return () => {
      activeRef.current = false;
    };
  }, []);

  useEffect(() => {
    setTicketId(
      `#${Math.random()
        .toString(36)
        .substring(2, 9)
        .toUpperCase()}`
    );

    const tg = (window as any).Telegram?.WebApp;

    try {
      tg?.expand?.();
    } catch {}

    // Only a server-verified Temple/Supabase name is prefilled. A raw
    // `initDataUnsafe` value is client-controlled and is never used here.
    setName(
      identity.displayName ||
        profile?.name ||
        profile?.full_name ||
        user?.user_metadata?.name ||
        user?.email?.split('@')[0] ||
        localStorage.getItem('temple_user') ||
        t.pilgrim
    );
  }, [identity.displayName, profile, user]);

  useEffect(() => () => {
    if (completionTimerRef.current !== null) window.clearTimeout(completionTimerRef.current);
    if (stampTimerRef.current !== null) window.clearTimeout(stampTimerRef.current);
  }, []);

  const triggerHaptic = (
    style:
      | 'light'
      | 'medium'
      | 'heavy'
      | 'error'
  ) => {
    const tg = (window as any).Telegram?.WebApp;

    try {
      if (tg?.HapticFeedback) {
        tg.HapticFeedback.impactOccurred(style);
      }
    } catch {}
  };

  const handleConfess = async () => {
    if (!name.trim()) {
      triggerHaptic('error');
      return;
    }

    triggerHaptic('heavy');

    setStep('processing');
    setTraceStatus('idle');
    setSaveError(false);

    // The ceremony is not conditioned on database availability. The trace is
    // reported separately and only ever claims persistence after the write
    // actually succeeded.
    //
    // The public chronicle receives a completion signal only. The pilgrim's
    // name, the selected burden and any confession text stay in this browser
    // and on the locally generated certificate; they are never written to the
    // public temple journal.
    void logTempleEvent({
      event_type: 'ABSOLUTION',
      message: 'Completed the Absolution ritual.',
      author: 'Anonymous',
    }).then((persisted) => {
      if (activeRef.current) {
        setTraceStatus(persisted ? 'saved' : 'failed');
      }
    });

    completionTimerRef.current = window.setTimeout(() => {
      setStep('receipt');

      triggerHaptic('medium');

      stampTimerRef.current = window.setTimeout(() => {
        setShowStamp(true);
        triggerHaptic('heavy');
        stampTimerRef.current = null;
      }, STAMP_DELAY);
      completionTimerRef.current = null;
    }, 2000);
  };

  const handleSave = async () => {
    const element = receiptRef.current;

    if (!element || isSaving) {
      return;
    }

    triggerHaptic('light');
    setSaveError(false);
    setIsSaving(true);

    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(element, {
        scale: 2,
        backgroundColor: CERTIFICATE_EXPORT_BACKGROUND,
        logging: false,
        useCORS: true,
        allowTaint: true,
        imageTimeout: 15000,
      });

      const image = canvas.toDataURL(
        'image/png',
        1
      );

      const link =
        document.createElement('a');

      link.download = `Sanctuary_Absolution_${ticketId}.png`;
      link.href = image;

      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error(
        'Failed to save absolution certificate:',
        error
      );

      setSaveError(true);

      const tg =
        (window as any).Telegram?.WebApp;

      try {
        tg?.showPopup?.({
          title: t.saveErrorTitle,
          message: t.saveErrorMessage,
          buttons: [
            {
              type: 'ok',
            },
          ],
        });
      } catch {}
    } finally {
      setIsSaving(false);
    }
  };

  const handleNewAbsolution = () => {
    if (completionTimerRef.current !== null) {
      window.clearTimeout(completionTimerRef.current);
      completionTimerRef.current = null;
    }
    if (stampTimerRef.current !== null) {
      window.clearTimeout(stampTimerRef.current);
      stampTimerRef.current = null;
    }

    setStep('confess');
    setShowStamp(false);
    setIsSaving(false);
    setSaveError(false);
    setTraceStatus('idle');
  };

  const traceLabel =
    traceStatus === 'saved'
      ? t.savedChronicle
      : traceStatus === 'failed'
        ? t.keptWithYou
        : t.complete;

  return (
    <div
      className={`absolution-page ${
        isModal ? 'absolution-page--modal' : ''
      } ${isModal ? styles.pageModal : styles.page}`}
      data-absolution-variant={variant}
      data-absolution-surface={isModal ? 'lamplight' : 'night-chapel'}
      data-temple-theme={isModal ? undefined : 'dark'}
      lang={language}
    >
      {!isModal && <div className={styles.grain} data-testid="absolution-grain" />}

      <div className={styles.aura} aria-hidden="true" />

      {!isModal && <TempleTopBar backTo="temple" tone="sanctuary" />}

      <section className={`absolution-stage ${styles.stage}`}>
        {step === 'confess' && (
          <div className={styles.panel}>
            <div className={styles.intro}>
              <div className={styles.crest}>
                <Image
                  data-testid="absolution-heart"
                  src={HEART_IMAGE}
                  alt={t.heartAlt}
                  width={96}
                  height={96}
                  crossOrigin="anonymous"
                  className={styles.heart}
                />
              </div>

              <p className={styles.eyebrow}>{t.eyebrow}</p>

              <h1 className={styles.title}>{t.title}</h1>

              <p className={styles.subtitle}>{t.subtitle}</p>
            </div>

            <div className={styles.rule} aria-hidden="true">
              <span>✦</span>
            </div>

            <div className={styles.fields}>
              <div className={styles.field}>
                <label htmlFor="absolution-burden" className={styles.label}>
                  {t.burdenLabel}
                </label>

                <select
                  id="absolution-burden"
                  value={sinKey}
                  onChange={(e) =>
                    setSinKey(e.target.value)
                  }
                  className={styles.select}
                >
                  {Object.entries(t.burdenOptions).map(
                    ([key, value]) => (
                      <option key={key} value={key}>
                        {value}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className={styles.field}>
                <label htmlFor="absolution-pilgrim" className={styles.label}>
                  {t.nameLabel}
                </label>

                <input
                  id="absolution-pilgrim"
                  type="text"
                  value={name}
                  onChange={(e) =>
                    setName(e.target.value)
                  }
                  placeholder={t.placeholder}
                  maxLength={120}
                  className={styles.input}
                />
              </div>

              <p data-testid="absolution-privacy" className={styles.privacy}>
                {t.privacy}
              </p>

              <button
                type="button"
                onClick={() => void handleConfess()}
                disabled={!name.trim()}
                className={styles.primary}
              >
                {t.button}
              </button>
            </div>
          </div>
        )}

        {step === 'processing' && (
          <div className={styles.processing}>
            <div className={styles.processingOrb}>
              <Image
                data-testid="absolution-heart"
                src={HEART_IMAGE}
                alt={t.heartAlt}
                width={96}
                height={96}
                crossOrigin="anonymous"
                className={styles.processingHeart}
              />
            </div>

            <p
              className={styles.processingText}
              role="status"
            >
              {t.processing}
            </p>
          </div>
        )}

        {step === 'receipt' && (
          <div className={styles.receipt}>
            <p
              className={styles.trace}
              data-trace-status={traceStatus}
              role="status"
              aria-live="polite"
            >
              {traceLabel}
            </p>

            <div
              ref={receiptRef}
              data-testid="absolution-certificate"
              data-material="night-vellum"
              className={styles.certificate}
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
                    <span className={styles.registerLabel}>
                      {t.issueDate}
                    </span>
                    <span className={styles.registerValue}>
                      {new Date().toLocaleDateString(TEMPLE_DATE_LOCALES[language])}
                    </span>
                  </div>

                  <div className={`${styles.registerItem} ${styles.registerItemEnd}`}>
                    <span className={styles.registerLabel}>
                      {t.issueId}
                    </span>
                    <span className={styles.registerValue}>
                      {ticketId}
                    </span>
                  </div>
                </div>

                <header className={styles.certificateHead}>
                  <div className={styles.certificateCrest}>
                    <Image
                      data-testid="absolution-certificate-heart"
                      src={HEART_IMAGE}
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

                  <h2 className={styles.certificateTitle}>
                    {t.receiptHeader}
                  </h2>

                  <p className={styles.certificateLabel}>
                    {t.certificateLabel}
                  </p>
                </header>

                <div className={styles.charterDivider} aria-hidden="true">
                  <span className={styles.dividerMark}>✦</span>
                </div>

                <p className={styles.charterPreamble}>
                  {t.charterPreamble}
                </p>

                <div className={styles.charterBody}>
                  <div>
                    <p className={styles.certificateTerm}>
                      {t.pilgrim}
                    </p>
                    <p className={styles.certificateName}>
                      {name}
                    </p>
                  </div>

                  <div>
                    <p className={styles.certificateTerm}>
                      {t.releasedBurden}
                    </p>
                    <p className={styles.certificateBurden}>
                      {sinText}
                    </p>
                  </div>

                  <div className={styles.charterVerdict}>
                    <div>
                      <p className={styles.certificateTerm}>
                        {t.balance}
                      </p>
                      <p className={styles.certificateClear}>
                        {t.clear}
                      </p>
                    </div>

                    <span className={styles.verdictAbsolved}>
                      {t.absolved}
                    </span>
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

                  <p className={styles.certificateSignature}>
                    {t.signature}
                  </p>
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
                        src={STAMP_IMAGE}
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

            {saveError && (
              <p className={styles.error} role="alert">
                {t.saveErrorMessage}
              </p>
            )}

            <div className={styles.controls}>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={isSaving || !showStamp}
                aria-busy={isSaving}
                className={styles.save}
              >
                <Download
                  size={14}
                  className={styles.saveIcon}
                  aria-hidden="true"
                />

                <span>
                  {isSaving ? t.saving : t.save}
                </span>
              </button>

              <button
                type="button"
                onClick={handleNewAbsolution}
                aria-label={t.newConfession}
                className={styles.reset}
              >
                <RotateCcw size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
