'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { RotateCcw, Download } from 'lucide-react';

import TempleTopBar from '@/components/TempleTopBar';
import AbsolutionCertificateView from '@/components/absolution/AbsolutionCertificate';
import { useAuth } from '@/components/AuthContext';
import useTempleIdentity from '@/hooks/useTempleIdentity';
import { logTempleEvent } from '@/lib/templeLogger';
import {
  loadAbsolutionHistory,
  loadAbsolutionRecordById,
  persistAbsolutionRecord,
  waitForVerifiedTempleIdentity,
} from '@/lib/absolution/client';
import {
  ABSOLUTION_DESIGN_VERSION,
  ABSOLUTION_MAX_HISTORY_ITEMS,
  isTempleLanguage,
  type AbsolutionRecord,
} from '@/lib/absolution/records';
import type { AbsolutionCertificate } from '@/lib/absolution/certificate';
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
import RitualSupportLine from '@/components/temple/RitualSupportLine';
import { TEMPLE_DATE_LOCALES } from '@/lib/i18n/config';

import styles from './absolution.module.css';

const STAMP_DELAY = 1200;

const HEART_IMAGE =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/Heart1.png';

/**
 * html2canvas needs a literal vellum colour for the exported canvas; this is
 * the same value as the shared `--charter-surface` certificate token.
 */
const CERTIFICATE_EXPORT_BACKGROUND = '#0c0918';

type PrivateStatus = 'idle' | 'pending' | 'saved' | 'local' | 'failed';

function certificateFilename(ticketId: string): string {
  return `Sanctuary_Absolution_${ticketId.replace(/^#/, '')}.png`;
}

async function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  if (typeof canvas.toBlob !== 'function') return null;

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 1);
  });
}

async function deliverCertificate(
  canvas: HTMLCanvasElement,
  filename: string
): Promise<void> {
  const blob = await canvasToBlob(canvas);

  if (blob && typeof document !== 'undefined') {
    const file = new File([blob], filename, { type: 'image/png' });
    const navigatorWithShare = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
      share?: (data: ShareData) => Promise<void>;
    };

    if (
      navigatorWithShare.share &&
      navigatorWithShare.canShare?.({ files: [file] })
    ) {
      try {
        await navigatorWithShare.share({ files: [file], title: filename });
        return;
      } catch (error) {
        if ((error as DOMException)?.name === 'AbortError') return;
      }
    }

    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');

    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return;
  }

  const dataUrl = canvas.toDataURL('image/png', 1);
  const link = document.createElement('a');

  link.href = dataUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;

    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }

  if (line) lines.push(line);
  return lines;
}

/**
 * Last-resort exporter for environments where html2canvas cannot parse a
 * remote image or a modern CSS declaration. It renders the same private
 * certificate data with the Canvas 2D API, so the visitor can still keep the
 * document instead of losing it behind an opaque export error.
 */
function drawFallbackCertificate(input: {
  date: string;
  ticket: string;
  title: string;
  label: string;
  preamble: string;
  pilgrimLabel: string;
  name: string;
  burdenLabel: string;
  burden: string;
  clearLabel: string;
  clear: string;
  absolved: string;
  quote: string;
  signature: string;
  sealLegend: string;
}): HTMLCanvasElement {
  const width = 1200;
  const height = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');

  if (!ctx) throw new Error('Certificate canvas is unavailable');

  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#0c0918');
  background.addColorStop(0.55, '#06050e');
  background.addColorStop(1, '#0c0918');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(199, 162, 94, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(44, 44, width - 88, height - 88);
  ctx.strokeStyle = 'rgba(199, 162, 94, 0.22)';
  ctx.strokeRect(62, 62, width - 124, height - 124);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#9d9280';
  ctx.font = '18px Georgia, serif';
  ctx.fillText(`${input.date}   ·   ${input.ticket}`, width / 2, 132);

  ctx.fillStyle = '#c7a25e';
  ctx.font = '16px Georgia, serif';
  ctx.fillText('INDULGENTIA', width / 2, 238);

  ctx.fillStyle = '#f1e7d2';
  ctx.font = '58px Georgia, serif';
  ctx.fillText(input.title, width / 2, 320);

  ctx.fillStyle = '#9d9280';
  ctx.font = '16px Georgia, serif';
  ctx.fillText(input.label, width / 2, 372);

  ctx.strokeStyle = 'rgba(199, 162, 94, 0.45)';
  ctx.beginPath();
  ctx.moveTo(260, 430);
  ctx.lineTo(940, 430);
  ctx.stroke();

  ctx.fillStyle = '#d8cbb0';
  ctx.font = 'italic 28px Georgia, serif';
  wrapCanvasText(ctx, input.preamble, 820).forEach((line, index) => {
    ctx.fillText(line, width / 2, 505 + index * 40);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#c7a25e';
  ctx.font = '15px Georgia, serif';
  ctx.fillText(input.pilgrimLabel, 190, 690);
  ctx.fillStyle = '#f1e7d2';
  ctx.font = '54px Georgia, serif';
  ctx.fillText(input.name.slice(0, 42), 190, 755);

  ctx.fillStyle = '#c7a25e';
  ctx.font = '15px Georgia, serif';
  ctx.fillText(input.burdenLabel, 190, 840);
  ctx.fillStyle = '#d27b78';
  ctx.font = 'italic 38px Georgia, serif';
  ctx.fillText(input.burden.slice(0, 52), 190, 895);

  ctx.strokeStyle = 'rgba(199, 162, 94, 0.3)';
  ctx.beginPath();
  ctx.moveTo(190, 960);
  ctx.lineTo(1010, 960);
  ctx.stroke();

  ctx.fillStyle = '#c7a25e';
  ctx.font = '15px Georgia, serif';
  ctx.fillText(input.clearLabel, 190, 1030);
  ctx.fillStyle = '#ebd29a';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText(input.clear, 190, 1095);
  ctx.fillStyle = '#d27b78';
  ctx.font = '15px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(input.absolved, 1010, 1095);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#d8cbb0';
  ctx.font = 'italic 26px Georgia, serif';
  wrapCanvasText(ctx, `“${input.quote}”`, 760).forEach((line, index) => {
    ctx.fillText(line, width / 2, 1220 + index * 38);
  });

  ctx.fillStyle = '#c7a25e';
  ctx.font = 'italic 28px Georgia, serif';
  ctx.fillText(input.signature, width / 2, 1390);

  ctx.fillStyle = '#9d9280';
  ctx.font = '14px Georgia, serif';
  ctx.fillText(input.sealLegend, width / 2, 1500);

  return canvas;
}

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
  const [certificateLanguage, setCertificateLanguage] = useState(language);
  const [designVersion, setDesignVersion] = useState(
    ABSOLUTION_DESIGN_VERSION
  );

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
  const recordIdRef = useRef<string | null>(null);
  const loadedRecordRef = useRef<string | null>(null);

  const sinText =
    t.burdenOptions[sinKey as keyof typeof t.burdenOptions];

  useEffect(() => {
    identityRef.current = identity;
  }, [identity]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    recordIdRef.current = new URLSearchParams(window.location.search).get(
      'record'
    );
  }, []);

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

  useEffect(() => {
    const recordId = recordIdRef.current;

    if (
      !recordId ||
      identity.status !== 'verified' ||
      loadedRecordRef.current === recordId
    ) {
      return;
    }

    loadedRecordRef.current = recordId;
    let cancelled = false;

    void (async () => {
      const token = await bearerTokenFor(identityRef.current);
      const record = await loadAbsolutionRecordById(recordId, token);

      if (cancelled || !activeRef.current || !record) return;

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
    })();

    return () => {
      cancelled = true;
    };
  }, [bearerTokenFor, identity.status]);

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
        language: pending.language,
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
    if (recordIdRef.current) return;

    const pending = readPendingAbsolution();

    if (!pending) return;

    pendingRef.current = pending;
    setName(pending.displayName);
    setSinKey(pending.burdenKey);
    setTicketId(`#${pending.record?.ticketNumber ?? pending.ticketNumber}`);
    setIssuedAt(pending.record?.issuedAt ?? pending.startedAt);
    setCertificateLanguage(
      pending.record?.language ??
        (isTempleLanguage(pending.language) ? pending.language : 'en')
    );
    setDesignVersion(
      pending.record?.designVersion ?? ABSOLUTION_DESIGN_VERSION
    );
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
      language,
      startedAt,
      publicStatus: 'pending',
      record: null,
    };

    pendingRef.current = pending;
    writePendingAbsolution(pending);

    setTicketId(`#${ticketNumber}`);
    setIssuedAt(startedAt);
    setCertificateLanguage(language);
    setDesignVersion(ABSOLUTION_DESIGN_VERSION);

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

    const filename = certificateFilename(ticketId);

    try {
      let exported = false;

      try {
        const { default: html2canvas } = await import('html2canvas');
        const canvas = await html2canvas(element, {
          scale: 2,
          backgroundColor: CERTIFICATE_EXPORT_BACKGROUND,
          logging: false,
          useCORS: true,
          // A tainted canvas cannot be exported. Keep CORS mandatory; if an
          // image cannot be read, the deterministic canvas fallback below is
          // used instead of throwing away the whole certificate.
          allowTaint: false,
          imageTimeout: 15000,
        });

        await deliverCertificate(canvas, filename);
        exported = true;
      } catch (richError) {
        console.warn(
          'Rich certificate export unavailable; using the canvas fallback:',
          richError
        );
      }

      if (!exported) {
        const fallback = drawFallbackCertificate({
          date: certificateDate,
          ticket: ticketId,
          title: t.receiptHeader,
          label: t.certificateLabel,
          preamble: t.charterPreamble,
          pilgrimLabel: t.pilgrim,
          name,
          burdenLabel: t.releasedBurden,
          burden: sinText || sinKey,
          clearLabel: t.balance,
          clear: t.clear,
          absolved: t.absolved,
          quote: t.receiptFooter,
          signature: t.signature,
          sealLegend: t.charterSealLegend,
        });

        await deliverCertificate(fallback, filename);
      }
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
    setCertificateLanguage(record.language);
    setDesignVersion(record.designVersion);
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
    setCertificateLanguage(language);
    setDesignVersion(ABSOLUTION_DESIGN_VERSION);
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

  // The receipt is always a pure render of the current certificate state. The
  // record itself is persisted in the ref/local storage, but the view must not
  // read a ref during render.
  const certificateView: AbsolutionCertificate = {
    ceremonyId: '',
    certificateNumber: ticketId.replace(/^#/, '') || 'UNKNOWN0000',
    pilgrimName: name,
    burdenKey: sinKey,
    language: certificateLanguage,
    designVersion,
    issuedAt: issuedAt || '',
  };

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

            <AbsolutionCertificateView
              ref={receiptRef}
              certificate={certificateView}
              showStamp={showStamp}
            />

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

            <RitualSupportLine ritual="absolution" />
          </div>
        )}
      </section>
    </div>
  );
}
