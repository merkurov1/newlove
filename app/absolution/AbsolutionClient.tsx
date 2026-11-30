'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { RotateCcw, Download } from 'lucide-react';

import TempleTopBar from '@/components/TempleTopBar';
import { useAuth } from '@/components/AuthContext';
import useTempleIdentity from '@/hooks/useTempleIdentity';
import { logTempleEvent } from '@/lib/templeLogger';
import {
  loadAbsolutionHistory,
  persistAbsolutionRecord,
  waitForVerifiedTempleIdentity,
} from '@/lib/absolution/client';
import {
  ABSOLUTION_MAX_HISTORY_ITEMS,
  type AbsolutionRecord,
} from '@/lib/absolution/records';
import {
  clearPendingAbsolution,
  createAbsolutionCompletionKey,
  createLocalTicketNumber,
  readPendingAbsolution,
  updatePendingAbsolution,
  writePendingAbsolution,
  type PendingAbsolution,
} from '@/lib/absolution/pending';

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

type PrivateStatus = 'idle' | 'pending' | 'saved' | 'local' | 'failed';

export type AbsolutionVariant = 'page' | 'modal';

export default function AbsolutionClient({
  variant = 'page',
}: {
  variant?: AbsolutionVariant;
}) {
  const { user, profile, session } = useAuth();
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
  const [issuedAt, setIssuedAt] = useState<string | null>(null);

  const [showStamp, setShowStamp] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [traceStatus, setTraceStatus] = useState<'idle' | 'saved' | 'failed'>('idle');
  const [privateStatus, setPrivateStatus] =
    useState<PrivateStatus>('idle');
  const [retrying, setRetrying] = useState(false);
  const [history, setHistory] = useState<AbsolutionRecord[]>([]);
  const [historyStatus, setHistoryStatus] =
    useState<'idle' | 'loading' | 'ready' | 'error'>('idle');

  const receiptRef = useRef<HTMLDivElement | null>(null);
  const completionTimerRef = useRef<number | null>(null);
  const stampTimerRef = useRef<number | null>(null);
  const activeRef = useRef(true);
  const pendingRef = useRef<PendingAbsolution | null>(null);
  const identityRef = useRef(identity);
  const sessionRef = useRef(session);
  const ceremonyStartedRef = useRef(false);

  const sinText =
    t.burdenOptions[sinKey as keyof typeof t.burdenOptions];

  useEffect(() => {
    identityRef.current = identity;
  }, [identity]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    activeRef.current = true;

    return () => {
      activeRef.current = false;
    };
  }, []);

  useEffect(() => {
    setTicketId((current) => current || `#${createLocalTicketNumber()}`);

    const tg = (window as any).Telegram?.WebApp;

    try {
      tg?.expand?.();
    } catch {}
  }, []);

  useEffect(() => {
    const fallbackName =
      identity.displayName ||
      profile?.name ||
      profile?.full_name ||
      user?.user_metadata?.name ||
      user?.email?.split('@')[0] ||
      localStorage.getItem('temple_user') ||
      t.pilgrim;

    // Only a server-verified Temple/Supabase name is prefilled. A raw
    // `initDataUnsafe` value is client-controlled and is never used here.
    // A recovered certificate keeps its own stored display-name snapshot.
    setName((current) => (current.trim() ? current : fallbackName));
  }, [identity.displayName, profile, user, t.pilgrim]);

  useEffect(() => {
    if (completionTimerRef.current !== null) window.clearTimeout(completionTimerRef.current);
    if (stampTimerRef.current !== null) window.clearTimeout(stampTimerRef.current);

    return () => {
      if (completionTimerRef.current !== null) window.clearTimeout(completionTimerRef.current);
      if (stampTimerRef.current !== null) window.clearTimeout(stampTimerRef.current);
    };
  }, []);

  const bearerTokenFor = useCallback(
    async (current: ReturnType<typeof useTempleIdentity>) => {
      const sessionToken = sessionRef.current?.access_token;

      if (sessionToken) return sessionToken;

      return current.getAuthToken?.() ?? null;
    },
    []
  );

  const patchPending = useCallback(
    (patch: Partial<Omit<PendingAbsolution, 'version'>>) => {
      const pending = pendingRef.current;

      if (!pending) return;

      pendingRef.current = updatePendingAbsolution(pending, patch);
    },
    []
  );

  const attemptPublicTrace = useCallback(() => {
    const pending = pendingRef.current;

    if (!pending || pending.publicStatus === 'saved') return;

    // The public chronicle receives a completion signal only. The pilgrim's
    // name, the selected burden and any certificate detail stay private. The
    // completion key makes a retry idempotent on the server.
    void logTempleEvent({
      event_type: 'ABSOLUTION',
      message: 'Completed the Absolution ritual.',
      author: 'Anonymous',
      completionKey: pending.completionKey,
      bearerToken:
        identityRef.current.source === 'telegram'
          ? identityRef.current.getAuthToken?.() ?? null
          : null,
    }).then((persisted) => {
      if (!activeRef.current) return;

      setTraceStatus(persisted ? 'saved' : 'failed');
      patchPending({ publicStatus: persisted ? 'saved' : 'failed' });
    });
  }, [patchPending]);

  const persistPrivateCompletion = useCallback(async () => {
    const pending = pendingRef.current;

    if (!pending || pending.record) {
      if (pending?.record) {
        setPrivateStatus('saved');
        setIssuedAt(pending.record.issuedAt);
        setTicketId(`#${pending.record.ticketNumber}`);
      }

      return;
    }

    // A Telegram Mini App may still be exchanging initData. Wait briefly for
    // the server-verified status; raw initDataUnsafe is never trusted. An
    // anonymous visitor resolves immediately and stays local-only.
    const current = await waitForVerifiedTempleIdentity(
      () => identityRef.current
    );

    if (!activeRef.current) return;

    if (current.status !== 'verified') {
      setPrivateStatus('local');
      return;
    }

    setPrivateStatus('pending');

    const token = await bearerTokenFor(current);
    const result = await persistAbsolutionRecord(
      {
        completionKey: pending.completionKey,
        burdenKey: pending.burdenKey,
        displayName: pending.displayName,
      },
      token
    );

    if (!activeRef.current) return;

    if (result.ok) {
      // Only now may the UI claim that the certificate is saved.
      setPrivateStatus('saved');
      setIssuedAt(result.record.issuedAt);
      setTicketId(`#${result.record.ticketNumber}`);
      patchPending({ record: result.record });
      setHistory((currentHistory) =>
        [
          result.record,
          ...currentHistory.filter((item) => item.id !== result.record.id),
        ].slice(0, ABSOLUTION_MAX_HISTORY_ITEMS)
      );
      setHistoryStatus('ready');
      return;
    }

    if (result.status === 401 || result.status === 403) {
      setPrivateStatus('local');
      return;
    }

    setPrivateStatus('failed');
  }, [bearerTokenFor, patchPending]);

  const refreshHistory = useCallback(async () => {
    const current = identityRef.current;

    if (current.status !== 'verified') {
      setHistory([]);
      setHistoryStatus('idle');
      return;
    }

    setHistoryStatus('loading');

    const token = await bearerTokenFor(current);
    const result = await loadAbsolutionHistory(token);

    if (!activeRef.current) return;

    if (result.ok) {
      setHistory(result.records);
      setHistoryStatus('ready');
      return;
    }

    setHistoryStatus('error');
  }, [bearerTokenFor]);

  useEffect(() => {
    if (identity.status === 'verified') {
      void refreshHistory();
      return;
    }

    setHistory([]);
    setHistoryStatus('idle');
  }, [identity.status, identity.source, identity.displayName, refreshHistory]);

  useEffect(() => {
    const pending = readPendingAbsolution();

    if (!pending) return;

    pendingRef.current = pending;
    setName(pending.displayName);
    setSinKey(pending.burdenKey);
    setTicketId(`#${pending.record?.ticketNumber ?? pending.ticketNumber}`);
    setIssuedAt(pending.record?.issuedAt ?? pending.startedAt);
    setStep('receipt');
    setShowStamp(true);

    if (pending.record) {
      setPrivateStatus('saved');
      setTraceStatus(pending.publicStatus === 'saved' ? 'saved' : 'idle');
      return;
    }

    setPrivateStatus('pending');
    setTraceStatus(
      pending.publicStatus === 'saved'
        ? 'saved'
        : pending.publicStatus === 'failed'
          ? 'failed'
          : 'idle'
    );

    // Recover by the same completion key. Both requests are idempotent, so a
    // timeout after a committed write returns the original record and public
    // trace instead of creating duplicates.
    if (pending.publicStatus !== 'saved') {
      attemptPublicTrace();
    }

    void persistPrivateCompletion();
  }, [attemptPublicTrace, persistPrivateCompletion]);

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
    const displayName = name.trim();

    if (!displayName) {
      triggerHaptic('error');
      return;
    }

    if (ceremonyStartedRef.current) {
      return;
    }

    ceremonyStartedRef.current = true;
    triggerHaptic('heavy');

    setStep('processing');
    setTraceStatus('idle');
    setSaveError(false);
    setPrivateStatus('pending');

    const completionKey = createAbsolutionCompletionKey();
    const ticketNumber =
      ticketId.replace(/^#/, '') || createLocalTicketNumber();
    const startedAt = new Date().toISOString();

    const pending: PendingAbsolution = {
      version: 1,
      completionKey,
      ticketNumber,
      burdenKey: sinKey,
      displayName,
      startedAt,
      publicStatus: 'pending',
      record: null,
    };

    pendingRef.current = pending;
    writePendingAbsolution(pending);

    setTicketId(`#${ticketNumber}`);
    setIssuedAt(startedAt);

    // The ceremony is not conditioned on database availability. Private
    // persistence and the anonymous public trace are independent; neither can
    // suppress the other and a guest always receives the local certificate.
    attemptPublicTrace();
    void persistPrivateCompletion();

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

  const handleRetryPrivate = async () => {
    if (retrying) return;

    setRetrying(true);
    setPrivateStatus('pending');

    try {
      await persistPrivateCompletion();
    } finally {
      if (activeRef.current) {
        setRetrying(false);
      }
    }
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

  const handleOpenHistory = (record: AbsolutionRecord) => {
    // Opening an older certificate is a local render from trusted template +
    // private record. It never writes a new public trace or a new private row.
    clearPendingAbsolution();
    pendingRef.current = null;

    setName(record.displayName);
    setSinKey(record.burdenKey);
    setTicketId(`#${record.ticketNumber}`);
    setIssuedAt(record.issuedAt);
    setPrivateStatus('saved');
    setTraceStatus('idle');
    setSaveError(false);
    setStep('receipt');
    setShowStamp(true);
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

    clearPendingAbsolution();
    pendingRef.current = null;
    ceremonyStartedRef.current = false;

    setStep('confess');
    setShowStamp(false);
    setIsSaving(false);
    setSaveError(false);
    setTraceStatus('idle');
    setPrivateStatus('idle');
    setIssuedAt(null);
    setTicketId(`#${createLocalTicketNumber()}`);
  };

  const traceLabel =
    traceStatus === 'saved'
      ? t.savedChronicle
      : traceStatus === 'failed'
        ? t.keptWithYou
        : t.complete;

  const privateLabel =
    privateStatus === 'saved'
      ? t.privateSaved
      : privateStatus === 'local'
        ? t.privateLocal
        : privateStatus === 'failed'
          ? t.privateError
          : privateStatus === 'pending'
            ? t.privateSaving
            : null;

  const canRetryPrivate =
    privateStatus === 'failed' ||
    (privateStatus === 'local' && identity.status === 'verified');

  const certificateDate = issuedAt
    ? new Date(issuedAt).toLocaleDateString(TEMPLE_DATE_LOCALES[language])
    : '';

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

              {identity.status === 'verified' &&
                (history.length > 0 || historyStatus === 'error') && (
                  <div
                    className={styles.history}
                    data-testid="absolution-history"
                  >
                    <p className={styles.historyTitle}>{t.historyTitle}</p>
                    <p className={styles.historyNote}>{t.historyNote}</p>

                    {historyStatus === 'error' ? (
                      <p className={styles.historyNote} role="status">
                        {t.historyError}
                      </p>
                    ) : (
                      <ul className={styles.historyList}>
                        {history.map((record) => (
                          <li key={record.id}>
                            <button
                              type="button"
                              className={styles.historyItem}
                              onClick={() => handleOpenHistory(record)}
                              aria-label={`${t.historyOpen} ${record.ticketNumber}`}
                            >
                              <span className={styles.historyTicket}>
                                #{record.ticketNumber}
                              </span>
                              <span className={styles.historyDate}>
                                {new Date(record.issuedAt).toLocaleDateString(
                                  TEMPLE_DATE_LOCALES[language]
                                )}
                              </span>
                              <span className={styles.historyBurden}>
                                {t.burdenOptions[record.burdenKey]}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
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

            {privateLabel && (
              <p
                className={styles.privateStatus}
                data-private-status={privateStatus}
                role="status"
                aria-live="polite"
              >
                {privateLabel}
              </p>
            )}

            {canRetryPrivate && (
              <button
                type="button"
                onClick={() => void handleRetryPrivate()}
                disabled={retrying}
                aria-busy={retrying}
                className={styles.retry}
              >
                {retrying ? t.privateRetrying : t.privateRetry}
              </button>
            )}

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
                      {certificateDate}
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
