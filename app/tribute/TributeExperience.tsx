'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase-browser';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';

import TempleTopBar from '@/components/TempleTopBar';
import styles from './tribute.module.css';
import { readPierrotTributeAttribution } from '@/lib/pierrot/orderAttribution';
import {
  MAX_TRIBUTE_AMOUNT,
  MIN_TRIBUTE_AMOUNT,
  isPartialTributeAmount,
  parseTributeAmountInput,
} from '@/lib/tributes/amount';
import { isTributeTempleLogEvent, tributeSignalDonorName } from '@/lib/tributes/realtime';
import {
  markTributeConfirmedOnce,
  trackTributeAmountSelected,
  trackTributeCheckoutCreated,
  trackTributeCheckoutReturned,
  trackTributePaymentAbandoned,
  trackTributePaymentConfirmed,
  trackTributePaymentFailed,
  trackTributeSupportView,
} from '@/lib/tributes/analytics';
import { parseTributeReturn } from '@/lib/tributes/returnFlow';
import { useTempleLocale } from '@/components/temple/TempleLocaleProvider';
import type { TempleCopy } from '@/lib/i18n/temple';
import type { TempleLanguage } from '@/lib/i18n/config';

const HEART_VIDEO =
  'https://txvkqcitalfbjytmnawq.supabase.co/storage/v1/object/public/media/-5300087847065473569.mp4';

const PRESETS = [5, 20, 100];
const PENDING_SESSION_KEY = 'tribute_pending_session_v1';
const OPEN_TIMEOUT_MS = 20_000;
const FOCUS_VERIFY_THROTTLE_MS = 5_000;

const supabase = createClient();

type PaymentState = 'verifying' | 'confirmed' | 'processing' | 'cancelled' | 'failed';

type PaymentResult = {
  state: PaymentState;
  title: string;
  detail: string;
};

type VerificationPayload = {
  status?: string;
  amount?: number | null;
  currency?: string;
  message?: string;
};

/**
 * The checkout route answers in technical English. Every non-English locale
 * gets one of the translated messages so the Tribute screen never mixes
 * languages.
 */
function localizeCheckoutError(
  message: string,
  language: TempleLanguage,
  errors: TempleCopy['tribute']['errors']
): string {
  if (language === 'en') {
    return message || errors.generic;
  }

  if (/amount|choose another|not valid/i.test(message)) {
    return errors.amount;
  }

  if (/payment|checkout|stripe|gateway|card/i.test(message)) {
    return errors.checkout;
  }

  return errors.generic;
}

type CheckoutResponse = {
  url?: string;
  sessionId?: string;
  error?: string;
  message?: string;
};

type TelegramWebApp = {
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy') => void;
    notificationOccurred?: (type: 'success' | 'error' | 'warning') => void;
  };
};

function getTelegramWebApp(): TelegramWebApp | null {
  if (typeof window === 'undefined') return null;

  const webApp = (
    window as Window & {
      Telegram?: { WebApp?: TelegramWebApp };
    }
  ).Telegram?.WebApp;

  return webApp && typeof webApp === 'object' ? webApp : null;
}

function readPendingSession(): string | null {
  if (typeof window === 'undefined') return null;

  try {
    return window.sessionStorage.getItem(PENDING_SESSION_KEY);
  } catch {
    return null;
  }
}

function writePendingSession(sessionId: string | null) {
  if (typeof window === 'undefined') return;

  try {
    if (sessionId) {
      window.sessionStorage.setItem(PENDING_SESSION_KEY, sessionId);
    } else {
      window.sessionStorage.removeItem(PENDING_SESSION_KEY);
    }
  } catch {
    // Checkout still works when sessionStorage is blocked.
  }
}

function formatAmount(amount: number): string {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

function presetAmount(value: unknown): number | null {
  const amount = Number(value);

  return PRESETS.includes(amount) ? amount : null;
}

export default function TributeExperience({
  embedded = false,
  initialAmount,
}: {
  embedded?: boolean;
  initialAmount?: number;
} = {}) {
  const { copy, language } = useTempleLocale();
  const t = copy.tribute;
  const reduceMotion = useReducedMotion() === true;
  const selectedPreset = presetAmount(initialAmount);
  const [amount, setAmount] = useState<number>(selectedPreset ?? 20);
  const [isCustom, setIsCustom] = useState(false);
  const [customText, setCustomText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [total24h, setTotal24h] = useState(0);
  const [pulse, setPulse] = useState(false);
  const [lastDonor, setLastDonor] = useState<string | null>(null);

  const [result, setResult] = useState<PaymentResult | null>(null);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const [checkoutFallbackUrl, setCheckoutFallbackUrl] = useState<string | null>(null);

  const channelNameRef = useRef(`tribute-live-${Math.random().toString(36).slice(2, 10)}`);

  const pulseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const donorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const summaryRequestRef = useRef(0);
  const lastFocusVerifyRef = useRef(0);

  useEffect(() => {
    trackTributeSupportView('tribute_ritual');

    if (embedded) {
      if (selectedPreset !== null) {
        trackTributeAmountSelected(selectedPreset, true);
      }

      return;
    }

    const preset = Number(new URLSearchParams(window.location.search).get('amount'));

    if (PRESETS.includes(preset)) {
      setAmount(preset);
      setIsCustom(false);
      trackTributeAmountSelected(preset, true);
    }
  }, [embedded, selectedPreset]);

  const fetchTotal = useCallback(async () => {
    const requestId = summaryRequestRef.current + 1;
    summaryRequestRef.current = requestId;

    try {
      const response = await fetch('/api/tribute/summary', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
      });

      if (!response.ok) {
        throw new Error(`Tribute summary failed (${response.status})`);
      }

      const payload = await response.json().catch(() => null);

      if (summaryRequestRef.current !== requestId) return;

      const total = Number(payload?.total);

      setTotal24h(Number.isFinite(total) && total > 0 ? total : 0);
    } catch (error) {
      console.error('Tribute total error:', error);
    }
  }, []);

  const triggerHaptic = useCallback((style: 'light' | 'medium' | 'heavy') => {
    try {
      const tg = getTelegramWebApp();

      if (tg?.HapticFeedback?.impactOccurred) {
        tg.HapticFeedback.impactOccurred(style);
      }
    } catch {
      // Telegram haptics are optional.
    }
  }, []);

  const triggerNotification = useCallback((type: 'success' | 'error' | 'warning') => {
    try {
      const tg = getTelegramWebApp();

      if (tg?.HapticFeedback?.notificationOccurred) {
        tg.HapticFeedback.notificationOccurred(type);
      }
    } catch {
      // Telegram haptics are optional.
    }
  }, []);

  const triggerPulse = useCallback(
    (donorName: string | null) => {
      setPulse(true);
      setLastDonor(donorName?.trim() || t.anonymous);

      triggerHaptic('heavy');

      if (pulseTimeoutRef.current) {
        clearTimeout(pulseTimeoutRef.current);
      }

      if (donorTimeoutRef.current) {
        clearTimeout(donorTimeoutRef.current);
      }

      pulseTimeoutRef.current = setTimeout(() => {
        setPulse(false);
        pulseTimeoutRef.current = null;
      }, 800);

      donorTimeoutRef.current = setTimeout(() => {
        setLastDonor(null);
        donorTimeoutRef.current = null;
      }, 4000);
    },
    [triggerHaptic]
  );

  const verifySession = useCallback(
    async (sessionId: string) => {
      setPendingSessionId(sessionId);
      writePendingSession(sessionId);

      setResult((previous) =>
        previous?.state === 'confirmed'
          ? previous
          : {
              state: 'verifying',
              title: t.return.verifyingTitle,
              detail: t.return.verifyingBody,
            }
      );

      try {
        const response = await fetch(
          `/api/tribute/verify?session_id=${encodeURIComponent(sessionId)}`,
          {
            method: 'GET',
            cache: 'no-store',
            credentials: 'same-origin',
          }
        );

        const payload: VerificationPayload = await response.json().catch(() => ({}));

        if (payload.status === 'confirmed') {
          const received =
            typeof payload.amount === 'number' && payload.amount > 0
              ? `$${formatAmount(payload.amount)}`
              : t.return.confirmedBody;

          setResult({
            state: 'confirmed',
            title: t.return.confirmedTitle,
            detail: `${received} ${t.return.confirmedBody}`,
          });

          setPendingSessionId(null);
          writePendingSession(null);
          triggerNotification('success');

          if (markTributeConfirmedOnce(sessionId)) {
            trackTributePaymentConfirmed(
              typeof payload.amount === 'number' ? payload.amount : null
            );
          }

          void fetchTotal();

          return;
        }

        if (payload.status === 'cancelled') {
          setResult({
            state: 'cancelled',
            title: t.return.cancelTitle,
            detail: t.return.cancelBody,
          });

          setPendingSessionId(null);
          writePendingSession(null);
          trackTributePaymentAbandoned('checkout_cancelled');

          return;
        }

        if (payload.status === 'failed') {
          setResult({
            state: 'failed',
            title: t.return.failedTitle,
            detail: t.return.failedBody,
          });

          setPendingSessionId(null);
          writePendingSession(null);
          triggerNotification('error');
          trackTributePaymentFailed('verification_failed');

          return;
        }

        setResult({
          state: 'processing',
          title: t.return.processingTitle,
          detail: t.return.processingBody,
        });

        setPendingSessionId(sessionId);
        triggerNotification('warning');
      } catch (error) {
        console.error('Tribute verification error:', error);

        setResult({
          state: 'processing',
          title: t.return.delayedTitle,
          detail: t.return.delayedBody,
        });

        setPendingSessionId(sessionId);
        writePendingSession(sessionId);
        trackTributePaymentFailed('verification_unreachable');
      }
    },
    [fetchTotal, triggerNotification]
  );

  useEffect(() => {
    void fetchTotal();

    const channel = supabase
      .channel(channelNameRef.current)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'temple_chronicle_signals',
          filter: 'event_type=eq.TRIBUTE',
        },
        (payload) => {
          const newRow = payload.new as {
            event_type?: unknown;
            public_name?: unknown;
            author?: unknown;
          } | null;

          if (!isTributeTempleLogEvent(newRow)) return;

          triggerPulse(tributeSignalDonorName(newRow));
          void fetchTotal();
        }
      )
      .subscribe((status) => {
        if (status === 'CHANNEL_ERROR') {
          console.error('Tribute realtime channel error');
        }
      });

    return () => {
      supabase.removeChannel(channel);

      if (pulseTimeoutRef.current) {
        clearTimeout(pulseTimeoutRef.current);
        pulseTimeoutRef.current = null;
      }

      if (donorTimeoutRef.current) {
        clearTimeout(donorTimeoutRef.current);
        donorTimeoutRef.current = null;
      }

      if (openTimeoutRef.current) {
        clearTimeout(openTimeoutRef.current);
        openTimeoutRef.current = null;
      }
    };
  }, [fetchTotal, triggerPulse]);

  // Handle the return URL. `status=success` is only a hint: verification
  // against Stripe decides whether a tribute is confirmed.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const parsedReturn = parseTributeReturn(window.location.search);

    if (parsedReturn.kind === 'cancel') {
      trackTributeCheckoutReturned('cancel');
      trackTributePaymentAbandoned('return_cancel');
      setResult({
        state: 'cancelled',
        title: t.return.cancelTitle,
        detail: t.return.cancelBody,
      });

      setPendingSessionId(null);
      writePendingSession(null);

      return;
    }

    if (parsedReturn.kind === 'success') {
      trackTributeCheckoutReturned('success');

      if (!parsedReturn.sessionId) {
        setResult({
          state: 'failed',
          title: t.return.missingRefTitle,
          detail: t.return.missingRefBody,
        });

        return;
      }

      void verifySession(parsedReturn.sessionId);

      return;
    }

    const pending = readPendingSession();

    if (pending) {
      trackTributeCheckoutReturned('pending');
      void verifySession(pending);
    }
  }, [verifySession]);

  // Telegram openLink leaves the Mini App alive in the background. On return,
  // release the loading state and verify a pending checkout without a polling
  // loop. This also covers browser bfcache restores.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleReturn = () => {
      if (document.visibilityState === 'hidden') return;

      setLoading(false);

      if (openTimeoutRef.current) {
        clearTimeout(openTimeoutRef.current);
        openTimeoutRef.current = null;
      }

      const pending = readPendingSession();

      if (!pending) return;

      const now = Date.now();

      if (now - lastFocusVerifyRef.current < FOCUS_VERIFY_THROTTLE_MS) {
        return;
      }

      lastFocusVerifyRef.current = now;
      void verifySession(pending);
    };

    window.addEventListener('focus', handleReturn);
    window.addEventListener('pageshow', handleReturn);
    document.addEventListener('visibilitychange', handleReturn);

    return () => {
      window.removeEventListener('focus', handleReturn);
      window.removeEventListener('pageshow', handleReturn);
      document.removeEventListener('visibilitychange', handleReturn);
    };
  }, [verifySession]);

  const selectedAmount = amount;
  const canSubmit =
    Number.isFinite(selectedAmount) &&
    selectedAmount >= MIN_TRIBUTE_AMOUNT &&
    selectedAmount <= MAX_TRIBUTE_AMOUNT;
  const busy = loading || result?.state === 'verifying';

  const handleTribute = async () => {
    const submitAmount = isCustom ? parseTributeAmountInput(customText) : amount;

    if (busy) return;

    if (submitAmount === null || !Number.isFinite(submitAmount)) {
      setErrorMsg(t.errors.amount);
      return;
    }

    triggerHaptic('medium');
    setLoading(true);
    setErrorMsg(null);
    setResult(null);
    setCheckoutFallbackUrl(null);

    if (isCustom) {
      trackTributeAmountSelected(submitAmount, false);
    }

    try {
      const donorName =
        typeof window !== 'undefined'
          ? localStorage.getItem('temple_user') || t.anonymous
          : t.anonymous;

      const pierrotAttribution = readPierrotTributeAttribution(
        typeof window !== 'undefined' ? window.location.search : null
      );

      const res = await fetch('/api/tribute/checkout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(submitAmount * 100) / 100,
          currency: 'usd',
          donor_name: donorName,
          message: t.subtitle,
          locale: language,
          ...(pierrotAttribution ? { pierrotAttribution } : {}),
        }),
      });

      let data: CheckoutResponse = {};
      const contentType = res.headers.get('content-type');

      if (contentType && contentType.includes('application/json')) {
        data = (await res.json().catch(() => ({}))) as CheckoutResponse;
      } else {
        const text = await res.text().catch(() => '');
        data = {
          error: text || t.errors.checkout,
        };
      }

      if (!res.ok) {
        throw new Error(data.error || data.message || t.errors.generic);
      }

      if (!data.url) {
        throw new Error(t.errors.generic);
      }

      if (typeof data.sessionId === 'string' && data.sessionId) {
        setPendingSessionId(data.sessionId);
        writePendingSession(data.sessionId);
      }

      trackTributeCheckoutCreated(submitAmount);

      try {
        const tg = getTelegramWebApp();

        if (tg && typeof tg.openLink === 'function') {
          tg.openLink(data.url, { try_instant_view: false });
        } else if (tg) {
          // Embedded Telegram webviews can block wallet redirects. Keep the
          // session alive and offer an explicit external-browser hand-off
          // instead of losing the payment.
          setCheckoutFallbackUrl(data.url);
          setLoading(false);
          return;
        } else {
          window.location.assign(data.url);
        }
      } catch {
        if (getTelegramWebApp()) {
          setCheckoutFallbackUrl(data.url);
          setLoading(false);
          return;
        }

        window.location.assign(data.url);
      }

      // If openLink fails silently, do not leave the interface frozen.
      openTimeoutRef.current = setTimeout(() => {
        setLoading(false);
        openTimeoutRef.current = null;
      }, OPEN_TIMEOUT_MS);
    } catch (error) {
      console.error('Tribute checkout error:', error);

      setErrorMsg(
        localizeCheckoutError(error instanceof Error ? error.message : '', language, t.errors)
      );
      setLoading(false);
      triggerNotification('error');
      trackTributePaymentFailed('checkout_create_failed');
    }
  };

  const getHeartStyle = () => {
    let filter = 'grayscale(62%) sepia(18%) brightness(0.84) contrast(1.06) saturate(0.88)';
    let scale = 1;
    let opacity = 0.92;

    if (total24h > 50) {
      filter = 'grayscale(34%) sepia(24%) brightness(0.96) contrast(1.05) saturate(1.06)';
      opacity = 0.97;
    }

    if (total24h > 200) {
      filter = 'grayscale(14%) sepia(18%) brightness(1.02) contrast(1.02) saturate(1.14)';
      scale = 1.018;
      opacity = 1;
    }

    if (pulse) {
      scale = 1.055;
      filter = 'brightness(1.15) saturate(1.22)';
      opacity = 1;
    }

    return {
      filter,
      scale,
      opacity,
    };
  };

  const heartStyle = getHeartStyle();

  return (
    <div
      className={`${embedded ? styles.pageModal : styles.page} tribute-page`}
      data-tribute-surface="night-chapel"
      data-tribute-variant={embedded ? 'modal' : 'page'}
      data-temple-theme={embedded ? undefined : 'dark'}
    >
      {!embedded && <div className={styles.grain} aria-hidden="true" />}
      {!embedded && <div className={styles.aura} aria-hidden="true" />}

      {!embedded && <TempleTopBar backTo="temple" />}

      <section className={styles.stage}>
        <header className={styles.header}>
          {!embedded && (
            <>
              <p className={styles.eyebrow}>{t.eyebrow}</p>
              <h1 className={styles.title}>{t.title}</h1>
              <p className={styles.subtitle}>{t.subtitle}</p>
              <span className={styles.rule} aria-hidden="true" />
            </>
          )}

          <p className={styles.statistic} aria-live="polite">
            <span className={styles.statisticMark} aria-hidden="true">
              ✦
            </span>
            {t.tributes24h(total24h.toFixed(0))}
          </p>
        </header>

        {result && (
          <div
            className={`${styles.notice} ${styles[result.state]}`}
            role={result.state === 'failed' ? 'alert' : 'status'}
            aria-live={result.state === 'failed' ? 'assertive' : 'polite'}
          >
            <p className={styles.noticeTitle}>{result.title}</p>
            <p className={styles.noticeDetail}>{result.detail}</p>

            {result.state === 'processing' && pendingSessionId && (
              <button
                type="button"
                onClick={() => void verifySession(pendingSessionId)}
                className={styles.noticeAction}
              >
                {t.checkStatus}
              </button>
            )}

            {result.state === 'cancelled' && (
              <button type="button" onClick={() => setResult(null)} className={styles.noticeAction}>
                {t.offerAgain}
              </button>
            )}
          </div>
        )}

        <div className={styles.altar}>
          <span
            className={styles.altarHalo}
            aria-hidden="true"
            style={{
              opacity: pulse ? 1 : Math.max(total24h / 250, 0.28),
            }}
          />
          <span className={styles.altarRing} aria-hidden="true" />

          <video
            src={HEART_VIDEO}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            aria-label={t.heartAria}
            className={styles.heartVideo}
            style={{
              filter: heartStyle.filter,
              transform: `scale(${heartStyle.scale})`,
              opacity: heartStyle.opacity,
              boxShadow: pulse
                ? '0 0 44px -16px color-mix(in srgb, var(--coral) 68%, transparent)'
                : undefined,
            }}
          />

          <div className={styles.donorAnchor}>
            <AnimatePresence>
              {lastDonor && (
                <motion.div
                  initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? undefined : { opacity: 0, y: -5 }}
                  transition={{ duration: reduceMotion ? 0 : 0.24, ease: 'easeOut' }}
                  role="status"
                  className={styles.donor}
                >
                  <span className={styles.donorHeart} aria-hidden="true">
                    ♥
                  </span>{' '}
                  {t.offeredTribute(lastDonor)}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div className={styles.panel}>
          <p className={styles.amountLabel}>{t.amountTitle}</p>

          <div className={styles.amounts} role="group" aria-label={t.amountTitle}>
            {PRESETS.map((value) => {
              const active = amount === value && !isCustom;

              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setAmount(value);
                    setCustomText('');
                    setIsCustom(false);
                    setErrorMsg(null);
                    triggerHaptic('light');
                    trackTributeAmountSelected(value, true);
                  }}
                  className={`${styles.amount} ${active ? styles.amountActive : ''}`}
                  aria-pressed={active}
                >
                  ${value}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setIsCustom(true);
                setAmount(0);
                setCustomText('');
                setErrorMsg(null);
                triggerHaptic('light');
              }}
              className={`${styles.amount} ${styles.amountCustom} ${
                isCustom ? styles.amountActive : ''
              }`}
              aria-label={t.customAria}
              aria-pressed={isCustom}
            >
              …
            </button>
          </div>

          {isCustom && (
            <div className={styles.customField}>
              <label className={styles.srOnly} htmlFor="tribute-custom-amount">
                {t.customAmount}
              </label>
              <input
                id="tribute-custom-amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                pattern="[0-9]*[.,]?[0-9]{0,2}"
                aria-label={t.customAria}
                className={styles.input}
                placeholder={t.customPlaceholder}
                value={customText}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  const next = e.target.value;

                  if (!isPartialTributeAmount(next)) return;

                  setCustomText(next);
                  setAmount(parseTributeAmountInput(next) ?? 0);
                  setErrorMsg(null);
                }}
                autoFocus
              />
            </div>
          )}

          {errorMsg && (
            <p className={styles.error} role="alert">
              {errorMsg}
            </p>
          )}

          {checkoutFallbackUrl && (
            <div className={styles.fallback} role="status">
              <p className={styles.fallbackText}>{t.telegramFallback}</p>

              <a
                href={checkoutFallbackUrl}
                target="_blank"
                rel="noreferrer noopener"
                className={styles.fallbackLink}
              >
                {t.openInBrowser}
              </a>

              {pendingSessionId && (
                <button
                  type="button"
                  onClick={() => void verifySession(pendingSessionId)}
                  className={styles.noticeAction}
                >
                  {t.checkStatus}
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleTribute}
            disabled={busy || !canSubmit}
            className={styles.primary}
          >
            {busy
              ? result?.state === 'verifying'
                ? t.verifying
                : t.openingCheckout
              : canSubmit
                ? t.offerCta(formatAmount(selectedAmount))
                : t.enterAmount}
          </button>

          <p className={styles.note}>
            {t.keepsOpen}
            <br />
            {t.thankLight}
          </p>
        </div>
      </section>
    </div>
  );
}
