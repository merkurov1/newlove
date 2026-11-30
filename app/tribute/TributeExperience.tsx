'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Heart, LockKeyhole } from 'lucide-react';
import { createClient } from '@/lib/supabase-browser';
import { TempleLocaleProvider, useTempleLocale } from '@/components/temple/TempleLocaleProvider';
import TempleLanguageSwitcher from '@/components/i18n/TempleLanguageSwitcher';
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
import { createTributeCheckout } from '@/lib/tributes/checkoutClient';
import { parseTributeReturn } from '@/lib/tributes/returnFlow';
import { readPublicIdentityPreference } from '@/lib/temple/publicIdentity';
import type { TempleCopy } from '@/lib/i18n/temple';
import type { TempleLanguage } from '@/lib/i18n/config';
import styles from '@/app/temple/temple.module.css';

const PRESETS = [5, 20, 100] as const;
const PENDING_SESSION_KEY = 'tribute_pending_session_v1';
const OPEN_TIMEOUT_MS = 20_000;
const FOCUS_VERIFY_THROTTLE_MS = 5_000;

type LiveChannel = ReturnType<ReturnType<typeof createClient>['channel']>;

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

type TelegramWebApp = {
  initData?: string;
  initDataUnsafe?: { user?: unknown };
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

/**
 * Telegram's SDK can exist on the normal web page too. Only the Mini App
 * bridge (real init data) may receive `openLink`; a plain browser must perform
 * a normal same-tab navigation.
 */
function isTelegramMiniApp(tg: TelegramWebApp | null): tg is TelegramWebApp {
  return Boolean(tg?.initData || tg?.initDataUnsafe?.user);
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

  return PRESETS.includes(amount as (typeof PRESETS)[number]) ? amount : null;
}

/**
 * The checkout route answers in technical English. Every non-English locale
 * gets a translated message so the Tribute screen never mixes languages.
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

/**
 * Hands the checkout URL to the Telegram Mini App bridge or the browser.
 *
 * Telegram returns control to the same Mini App, so the pending session stays
 * in sessionStorage and is verified when the document becomes visible again.
 * An embedded webview that cannot open the link explicitly receives the
 * fallback card instead of silently losing the payment.
 */
function openCheckout(
  url: string,
  onFallback: (url: string) => void
): 'telegram' | 'fallback' | 'browser' {
  const tg = getTelegramWebApp();

  if (isTelegramMiniApp(tg)) {
    if (typeof tg.openLink === 'function') {
      try {
        tg.openLink(url, { try_instant_view: false });
        return 'telegram';
      } catch {
        onFallback(url);
        return 'fallback';
      }
    }

    onFallback(url);
    return 'fallback';
  }

  if (typeof window !== 'undefined') {
    window.location.assign(url);
  }

  return 'browser';
}

export default function TributeExperience({
  embedded = false,
  initialAmount,
}: {
  embedded?: boolean;
  initialAmount?: number;
} = {}) {
  const { copy, language } = useTempleLocale();

  return (
    <TempleLocaleProvider language={language}>
      <TributeSurface
        copy={copy}
        language={language}
        embedded={embedded}
        initialAmount={initialAmount}
      />
    </TempleLocaleProvider>
  );
}

function TributeSurface({
  copy,
  language,
  embedded,
  initialAmount,
}: {
  copy: TempleCopy;
  language: TempleLanguage;
  embedded: boolean;
  initialAmount?: number;
}) {
  const { path } = useTempleLocale();
  const t = copy.tribute;
  const [customText, setCustomText] = useState('');
  const [pending, setPending] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [suggestedAmount, setSuggestedAmount] = useState<number | null>(
    presetAmount(initialAmount)
  );

  const [total24h, setTotal24h] = useState(0);
  const [pulse, setPulse] = useState(false);
  const [lastDonor, setLastDonor] = useState<string | null>(null);

  const [result, setResult] = useState<PaymentResult | null>(null);
  const [pendingSessionId, setPendingSessionId] = useState<string | null>(null);
  const [checkoutFallbackUrl, setCheckoutFallbackUrl] = useState<string | null>(null);

  const channelNameRef = useRef(`tribute-live-${Math.random().toString(36).slice(2, 10)}`);
  const pendingRef = useRef(false);
  const pulseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const donorTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const summaryRequestRef = useRef(0);
  const lastFocusVerifyRef = useRef(0);

  useEffect(() => {
    trackTributeSupportView('tribute');

    if (embedded) return;

    const requested = presetAmount(new URLSearchParams(window.location.search).get('amount'));

    if (requested !== null) setSuggestedAmount(requested);
  }, [embedded]);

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

      if (pulseTimeoutRef.current) clearTimeout(pulseTimeoutRef.current);
      if (donorTimeoutRef.current) clearTimeout(donorTimeoutRef.current);

      pulseTimeoutRef.current = setTimeout(() => {
        setPulse(false);
        pulseTimeoutRef.current = null;
      }, 900);

      donorTimeoutRef.current = setTimeout(() => {
        setLastDonor(null);
        donorTimeoutRef.current = null;
      }, 4000);
    },
    [t.anonymous, triggerHaptic]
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
    [fetchTotal, t.return, triggerNotification]
  );

  useEffect(() => {
    void fetchTotal();

    let client: ReturnType<typeof createClient> | null = null;
    let channel: LiveChannel | null = null;

    try {
      client = createClient();
      channel = client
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
    } catch (error) {
      // A missing browser key must not break the payment page. The total still
      // loads from /api/tribute/summary and checkout stays available.
      console.error('Tribute realtime unavailable:', error);
    }

    return () => {
      if (client && channel) client.removeChannel(channel);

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

    const pendingSession = readPendingSession();

    if (pendingSession) {
      trackTributeCheckoutReturned('pending');
      void verifySession(pendingSession);
    }
  }, [t.return, verifySession]);

  // Telegram openLink leaves the Mini App alive in the background. On return,
  // release the loading state and verify a pending checkout without polling.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleReturn = () => {
      if (document.visibilityState === 'hidden') return;

      setPending(null);
      pendingRef.current = false;

      if (openTimeoutRef.current) {
        clearTimeout(openTimeoutRef.current);
        openTimeoutRef.current = null;
      }

      const pendingSession = readPendingSession();

      if (!pendingSession) return;

      const now = Date.now();

      if (now - lastFocusVerifyRef.current < FOCUS_VERIFY_THROTTLE_MS) {
        return;
      }

      lastFocusVerifyRef.current = now;
      void verifySession(pendingSession);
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

  const startCheckout = useCallback(
    async (amount: number, preset: boolean) => {
      if (pendingRef.current) return;

      if (!Number.isFinite(amount) || amount < MIN_TRIBUTE_AMOUNT || amount > MAX_TRIBUTE_AMOUNT) {
        setErrorMsg(t.invalidAmount(String(MIN_TRIBUTE_AMOUNT), formatAmount(MAX_TRIBUTE_AMOUNT)));
        return;
      }

      pendingRef.current = true;
      setPending(amount);
      setErrorMsg(null);
      setResult(null);
      setCheckoutFallbackUrl(null);
      triggerHaptic('medium');
      trackTributeAmountSelected(amount, preset);

      try {
        const donorName =
          typeof window !== 'undefined'
            ? localStorage.getItem('temple_user') || t.anonymous
            : t.anonymous;

        const { url, sessionId } = await createTributeCheckout({
          amount,
          donorName,
          message: t.subtitle,
          locale: language,
          publicIdentity: readPublicIdentityPreference(),
          search: typeof window !== 'undefined' ? window.location.search : null,
        });

        if (sessionId) {
          setPendingSessionId(sessionId);
          writePendingSession(sessionId);
        }

        trackTributeCheckoutCreated(amount);

        const handoff = openCheckout(url, (fallbackUrl) => {
          setCheckoutFallbackUrl(fallbackUrl);
          pendingRef.current = false;
          setPending(null);
        });

        if (handoff === 'fallback') return;

        // If openLink/navigation fails silently, do not leave the interface
        // frozen. The visitor can retry; the server has already created the
        // session and double-click protection stays on while pending.
        openTimeoutRef.current = setTimeout(() => {
          pendingRef.current = false;
          setPending(null);
          openTimeoutRef.current = null;
        }, OPEN_TIMEOUT_MS);
      } catch (error) {
        console.error('Tribute checkout error:', error);

        pendingRef.current = false;
        setPending(null);
        setErrorMsg(
          localizeCheckoutError(error instanceof Error ? error.message : '', language, t.errors)
        );
        triggerNotification('error');
        trackTributePaymentFailed('checkout_create_failed');
      }
    },
    [language, t, triggerHaptic, triggerNotification]
  );

  const startCustomCheckout = () => {
    const amount = parseTributeAmountInput(customText);

    if (amount === null) {
      setErrorMsg(t.invalidAmount(String(MIN_TRIBUTE_AMOUNT), formatAmount(MAX_TRIBUTE_AMOUNT)));
      return;
    }

    void startCheckout(amount, false);
  };

  const busy = pending !== null || result?.state === 'verifying';

  const resultClass =
    result?.state === 'confirmed'
      ? `${styles.supportResult} ${styles.supportResultConfirmed}`
      : result?.state === 'failed'
        ? `${styles.supportResult} ${styles.supportResultFailed}`
        : result?.state === 'cancelled'
          ? `${styles.supportResult} ${styles.supportResultQuiet}`
          : styles.supportResult;

  const liveLine = t.tributes24h(total24h.toFixed(0));

  return (
    <div className={styles.supportStage} data-temple-theme="light" data-testid="tribute-page">
      <div className={styles.supportShell}>
        {!embedded && (
          <header className={styles.supportHeader}>
            <Link href={path('sanctuary')} className={styles.navLink}>
              <span aria-hidden="true">←</span>
              <span>{t.backToTemple}</span>
            </Link>
            <div className="flex items-center gap-3">
              <TempleLanguageSwitcher />
              <span className={styles.navMark}>Heart &amp; Angel</span>
            </div>
          </header>
        )}

        <main>
          <div className={styles.supportHero}>
            <p className={styles.supportEyebrow}>{t.eyebrow}</p>
            <h1 className={styles.supportHeading}>{t.title}</h1>
            <p className={styles.supportLead}>{t.subtitle}</p>
          </div>

          {result && (
            <div
              className={resultClass}
              role={result.state === 'failed' ? 'alert' : 'status'}
              aria-live={result.state === 'failed' ? 'assertive' : 'polite'}
            >
              <p className={styles.supportResultTitle}>{result.title}</p>
              <p className={styles.supportResultBody}>{result.detail}</p>

              {result.state === 'processing' && pendingSessionId && (
                <button
                  type="button"
                  onClick={() => void verifySession(pendingSessionId)}
                  className={styles.supportResultAction}
                >
                  {t.checkStatus}
                </button>
              )}

              {result.state === 'cancelled' && (
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className={styles.supportResultAction}
                >
                  {t.offerAgain}
                </button>
              )}
            </div>
          )}

          <section className={styles.supportForm} aria-labelledby="tribute-amount-title">
            <p id="tribute-amount-title" className={styles.supportFormLabel}>
              {t.chooseAmount}
            </p>

            <div className={styles.supportPresets}>
              {PRESETS.map((amount) => {
                const active = suggestedAmount === amount;

                return (
                  <button
                    key={amount}
                    type="button"
                    onClick={() => {
                      setSuggestedAmount(amount);
                      void startCheckout(amount, true);
                    }}
                    disabled={busy}
                    className={`${styles.supportPreset} ${
                      active ? styles.supportPresetActive : ''
                    }`}
                    aria-label={t.offerCta(String(amount))}
                    title={t.offerCta(String(amount))}
                  >
                    {pending === amount ? t.opening : `$${amount}`}
                  </button>
                );
              })}
            </div>

            <div className={styles.customRow}>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                pattern="[0-9]*[.,]?[0-9]{0,2}"
                aria-label={t.customAria}
                placeholder={t.customPlaceholder}
                className={styles.customInput}
                value={customText}
                onChange={(event) => {
                  const next = event.target.value;

                  if (!isPartialTributeAmount(next)) return;

                  setCustomText(next);
                  setErrorMsg(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    startCustomCheckout();
                  }
                }}
              />
              <button
                type="button"
                onClick={startCustomCheckout}
                disabled={busy || !customText.trim()}
                className={styles.supportSubmit}
              >
                {pending !== null ? t.opening : t.continue}
              </button>
            </div>

            {errorMsg && (
              <p className={styles.supportError} role="alert">
                {errorMsg}
              </p>
            )}

            <p className={styles.supportStatus} aria-live="polite">
              {pending !== null ? t.opening : t.status}
            </p>
          </section>

          {checkoutFallbackUrl && (
            <div className={styles.supportFallback} role="status">
              <p className={styles.supportFallbackText}>{t.telegramFallback}</p>

              <a
                href={checkoutFallbackUrl}
                target="_blank"
                rel="noreferrer noopener"
                className={styles.supportFallbackLink}
              >
                {t.openInBrowser}
              </a>

              {pendingSessionId && (
                <button
                  type="button"
                  onClick={() => void verifySession(pendingSessionId)}
                  className={styles.supportResultAction}
                >
                  {t.checkStatus}
                </button>
              )}
            </div>
          )}

          <p className={styles.secureNote}>
            <LockKeyhole
              size={12}
              aria-hidden="true"
              style={{ display: 'inline', verticalAlign: '-2px' }}
            />{' '}
            {t.secureNote}
          </p>

          <p className={styles.secureNote}>
            <Heart
              size={12}
              aria-hidden="true"
              style={{ display: 'inline', verticalAlign: '-2px' }}
            />{' '}
            {t.thankLight}
          </p>

          <div
            className={`${styles.supportLive} ${pulse ? styles.supportLiveActive : ''}`}
            aria-live="polite"
          >
            <span className={styles.supportLiveCount}>{liveLine}</span>
            {lastDonor && (
              <span className={styles.supportLiveDonor}>
                <span aria-hidden="true">♥</span> {t.offeredTribute(lastDonor)}
              </span>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
