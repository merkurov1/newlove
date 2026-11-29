'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Heart, LockKeyhole } from 'lucide-react';
import {
  MAX_TRIBUTE_AMOUNT,
  MIN_TRIBUTE_AMOUNT,
  isPartialTributeAmount,
  parseTributeAmountInput,
} from '@/lib/tributes/amount';
import {
  trackTributeAmountSelected,
  trackTributeCheckoutCreated,
  trackTributeSupportView,
} from '@/lib/tributes/analytics';
import {
  createTributeCheckout,
  openSecureCheckout,
} from '@/lib/tributes/checkoutClient';
import { readPublicIdentityPreference } from '@/lib/temple/publicIdentity';
import styles from '../temple.module.css';
import { useTempleLocale } from '@/components/temple/TempleLocaleProvider';
import TempleLanguageSwitcher from '@/components/i18n/TempleLanguageSwitcher';
import type { TempleCopy } from '@/lib/i18n/temple';
import type { TempleLanguage } from '@/lib/i18n/config';

const PRESETS = [5, 20, 100] as const;

/**
 * The checkout route answers in technical English. Every non-English locale
 * gets a translated fallback instead of a mixed-language error.
 */
function localizeSupportError(
  message: string,
  language: TempleLanguage,
  copy: TempleCopy['support']
): string {
  if (language === 'en') {
    return message || copy.checkoutError;
  }

  if (/amount/i.test(message)) {
    return copy.invalidAmount(
      String(MIN_TRIBUTE_AMOUNT),
      formatAmount(MAX_TRIBUTE_AMOUNT)
    );
  }

  return copy.checkoutError;
}

function formatAmount(amount: number): string {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

/**
 * The non-modal payment selection step for the Temple.
 *
 * A preset amount is a complete instruction and goes straight to the existing
 * Stripe Checkout route. A custom amount becomes a complete instruction only
 * after it has been parsed and validated locally, and the server validates it
 * again. No modal is opened and `/tribute` is never used as an intermediate
 * page. The visitor still confirms payment on Stripe's hosted checkout.
 */
export default function TempleSupportClient() {
  const { copy, language, path } = useTempleLocale();
  const t = copy.support;
  const [customText, setCustomText] = useState('');
  const [pending, setPending] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    trackTributeSupportView('temple_support');
  }, []);

  const startCheckout = useCallback(
    async (amount: number, preset: boolean) => {
      if (pending !== null) return;

      setPending(amount);
      setError(null);

      if (preset) {
        trackTributeAmountSelected(amount, true);
      }

      try {
        const donorName =
          typeof window !== 'undefined'
            ? localStorage.getItem('temple_user') || 'Pilgrim'
            : 'Pilgrim';

        const { url } = await createTributeCheckout({
          amount,
          donorName,
          message: t.heading,
          locale: language,
          publicIdentity: readPublicIdentityPreference(),
          search:
            typeof window !== 'undefined'
              ? window.location.search
              : null,
        });

        trackTributeCheckoutCreated(amount);
        openSecureCheckout(url);
        window.setTimeout(() => setPending(null), 20_000);
      } catch (checkoutError) {
        console.error('Temple support checkout error:', checkoutError);
        setPending(null);
        setError(
          localizeSupportError(
            checkoutError instanceof Error ? checkoutError.message : '',
            language,
            t
          )
        );
      }
    },
    [pending]
  );

  const startCustomCheckout = () => {
    const amount = parseTributeAmountInput(customText);

    if (amount === null) {
      setError(
        t.invalidAmount(
          String(MIN_TRIBUTE_AMOUNT),
          formatAmount(MAX_TRIBUTE_AMOUNT)
        )
      );
      return;
    }

    trackTributeAmountSelected(amount, false);
    void startCheckout(amount, false);
  };

  return (
    <div className={styles.supportStage} data-temple-theme="light">
      <div className={styles.supportShell}>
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

        <main data-testid="temple-support-step">
          <div className={styles.supportHero}>
            <p className={styles.supportEyebrow}>{t.eyebrow}</p>
            <h1 className={styles.supportHeading}>{t.heading}</h1>
            <p className={styles.supportLead}>{t.lead}</p>
          </div>

          <section
            className={styles.supportForm}
            aria-labelledby="support-amount-title"
          >
            <p id="support-amount-title" className={styles.supportFormLabel}>
              {t.chooseAmount}
            </p>

            <div className={styles.supportPresets}>
              {PRESETS.map(amount => (
                <button
                  key={amount}
                  type="button"
                  onClick={() => void startCheckout(amount, true)}
                  disabled={pending !== null}
                  className={styles.supportPreset}
                  aria-label={t.supportAmount(amount)}
                  title={t.supportAmountTitle(amount)}
                >
                  {pending === amount ? t.opening : `$${amount}`}
                </button>
              ))}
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
                  setError(null);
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
                disabled={pending !== null || !customText.trim()}
                className={styles.supportSubmit}
              >
                {t.continue}
              </button>
            </div>

            {error && (
              <p className={styles.supportError} role="alert">
                {error}
              </p>
            )}

            <p className={styles.supportStatus} aria-live="polite">
              {pending !== null
                ? t.opening
                : t.status}
            </p>
          </section>

          <p className={styles.secureNote}>
            <LockKeyhole
              size={12}
              aria-hidden="true"
              style={{ display: 'inline', verticalAlign: '-2px' }}
            />{' '}
            {t.stripe}
          </p>

          <p className={styles.secureNote}>
            <Heart
              size={12}
              aria-hidden="true"
              style={{ display: 'inline', verticalAlign: '-2px' }}
            />{' '}
            {t.thanks}
          </p>
        </main>
      </div>
    </div>
  );
}
