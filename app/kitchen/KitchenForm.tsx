'use client';

import { useRef, useState } from 'react';

import {
  KITCHEN_INTERESTS,
  type KitchenCopy,
  type KitchenInterest,
  type KitchenLanguage,
} from '@/lib/kitchen/content';
import styles from './kitchen.module.css';
import { GA_EVENTS, trackGaEvent } from '@/lib/analytics/ga4';
import { getStoredUtm } from '@/lib/analytics/utm';

export default function KitchenForm({
  language,
  copy,
}: {
  language: KitchenLanguage;
  copy: KitchenCopy;
}) {
  const [email, setEmail] = useState('');
  const [interests, setInterests] = useState<KitchenInterest[]>([]);
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const startedAt = useRef(Date.now());
  const honeypot = useRef<HTMLInputElement>(null);

  const labels: Record<KitchenInterest, string> = {
    video: copy.i1,
    cards: copy.i2,
    piero: copy.i3,
    book: copy.i4,
  };

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (state === 'sending') return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
      setState('error');
      return;
    }
    setState('sending');
    const utm = getStoredUtm();
    try {
      const response = await fetch('/api/kitchen/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          language,
          interests,
          source:
            window.location.search ||
            (Object.keys(utm).length
              ? `?${new URLSearchParams(utm).toString()}`
              : null),
          website: honeypot.current?.value || '',
          formStartedAt: startedAt.current,
        }),
      });
      if (response.ok) {
        // One GA4 lead event per successful signup (the form is replaced by
        // the done state, and resubmits are guarded above). No email or
        // other identity is sent; UTM rides along as attribution params.
        trackGaEvent(GA_EVENTS.generateLead, {
          method: 'kitchen_subscribe',
          language,
          interests_count: interests.length,
          ...utm,
        });
      }
      setState(response.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  }

  if (state === 'done') {
    return (
      <p className={styles.ok} role="status">
        {copy.ok}
      </p>
    );
  }

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <div className={styles.row}>
        <label htmlFor="kitchen-email" className={styles.srOnly}>
          {copy.emailLabel}
        </label>
        <input
          id="kitchen-email"
          className={styles.email}
          type="email"
          dir="ltr"
          name="email"
          autoComplete="email"
          inputMode="email"
          required
          placeholder={copy.email}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <input
          ref={honeypot}
          className={styles.srOnly}
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />
        <button className={styles.go} type="submit" disabled={state === 'sending'}>
          {copy.btn}
        </button>
      </div>
      <p className={styles.q}>{copy.q}</p>
      <div className={styles.chips}>
        {KITCHEN_INTERESTS.map((interest) => {
          const pressed = interests.includes(interest);
          return (
            <button
              key={interest}
              type="button"
              aria-pressed={pressed}
              onClick={() =>
                setInterests((current) =>
                  pressed
                    ? current.filter((value) => value !== interest)
                    : [...current, interest]
                )
              }
            >
              {labels[interest]}
            </button>
          );
        })}
      </div>
      <p className={styles.note}>{copy.note}</p>
      {state === 'error' ? (
        <p className={styles.err} role="alert">
          {copy.err}
        </p>
      ) : null}
    </form>
  );
}
