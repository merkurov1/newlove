'use client';

import { useEffect, useRef, useState } from 'react';
import { useTempleLocale } from './TempleLocaleProvider';
import { readPublicIdentityPreference } from '@/lib/temple/publicIdentity';
import { TRIBUTE_PRESETS } from '@/lib/tributes/amount';
import {
  trackTributeAmountSelected,
  trackTributeCheckoutCreated,
  trackTributeSupportView,
} from '@/lib/tributes/analytics';
import {
  captureTributeUtm,
  createTributeCheckout,
  openSecureCheckout,
} from '@/lib/tributes/checkoutClient';
import styles from './RitualSupportLine.module.css';

export type RitualSupportRitual = 'calm' | 'letitgo' | 'absolution' | 'cast';

/**
 * One quiet line inside the existing completion screen of a ritual — never a
 * separate "after the ritual" page. A clicked preset is a complete
 * instruction: it starts the existing secure Stripe tribute checkout for that
 * exact amount in one click, exactly like the Temple home candle row. The
 * visitor still confirms the payment on Stripe's hosted page, and the server
 * validates the amount again.
 */
export default function RitualSupportLine({
  ritual,
}: {
  ritual: RitualSupportRitual;
}) {
  const { copy, language } = useTempleLocale();
  const t = copy.sanctuary;
  const [pendingAmount, setPendingAmount] = useState<number | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const viewedRef = useRef(false);
  const source = `ritual_complete:${ritual}`;

  useEffect(() => {
    if (viewedRef.current) return;
    viewedRef.current = true;

    // Landing UTMs survive the walk from the Temple door to this moment.
    captureTributeUtm(window.location.search);
    trackTributeSupportView(`ritual_complete_${ritual}`);
  }, [ritual]);

  const startAmountCheckout = async (amount: number) => {
    if (pendingAmount !== null) return;

    setPendingAmount(amount);
    setPaymentError(null);
    trackTributeAmountSelected(amount, true, source);

    try {
      const { url } = await createTributeCheckout({
        amount,
        donorName: localStorage.getItem('temple_user') || 'Pilgrim',
        message: t.tributeCopy,
        locale: language,
        publicIdentity: readPublicIdentityPreference(),
        search: window.location.search,
        source,
      });

      trackTributeCheckoutCreated(amount, source);
      openSecureCheckout(url);

      // Keep the button pending while the browser or Telegram WebView leaves
      // for Stripe; a slow hand-off can be retried after the timeout.
      window.setTimeout(() => setPendingAmount(null), 20_000);
    } catch (error) {
      console.error('Ritual tribute checkout error:', error);
      setPendingAmount(null);
      setPaymentError(
        error instanceof Error ? error.message : copy.tribute.errors.checkout
      );
    }
  };

  return (
    <div
      className={styles.line}
      data-testid={`ritual-support-${ritual}`}
      role="group"
      aria-label={t.supportAmountGroup}
    >
      <p className={styles.text}>{t.ritualSupportLine}</p>
      <div className={styles.amounts}>
        {TRIBUTE_PRESETS.map((amount) => (
          <button
            key={amount}
            type="button"
            onClick={() => void startAmountCheckout(amount)}
            disabled={pendingAmount !== null}
            className={styles.amount}
            aria-label={t.supportAmount(amount)}
            title={t.supportAmountTitle(amount)}
          >
            {pendingAmount === amount ? t.opening : `$${amount}`}
          </button>
        ))}
      </div>
      {paymentError && (
        <p className={styles.error} role="alert">
          {paymentError}
        </p>
      )}
    </div>
  );
}
