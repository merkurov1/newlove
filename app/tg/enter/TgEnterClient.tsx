'use client';

import { useEffect, useRef, useState } from 'react';

type Status = 'preparing' | 'submitting' | 'error';

function readToken(): string {
  if (typeof window === 'undefined') return '';

  const hash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const params = new URLSearchParams(window.location.search);

  return (hash || params.get('token') || '').trim();
}

/**
 * Reads the one-time token from the URL fragment, posts it to the session
 * exchange and follows the server-issued redirect. The fragment is never sent
 * to the web server by the browser, so it does not appear in access logs.
 */
export default function TgEnterClient() {
  const [status, setStatus] = useState<Status>('preparing');
  const [message, setMessage] = useState('');
  const submittedRef = useRef(false);

  useEffect(() => {
    const run = () => {
      if (submittedRef.current) return;
      submittedRef.current = true;

      const params = new URLSearchParams(window.location.search);
      const serverError = params.get('error');

      if (serverError) {
        setStatus('error');
        setMessage(
          serverError === 'unavailable'
            ? 'The entrance is temporarily unavailable. Please request a new link in Telegram.'
            : 'This entrance link is invalid or has expired. Please request a new link in Telegram.'
        );
        return;
      }

      const token = readToken();

      if (!token) {
        setStatus('error');
        setMessage(
          'This entrance link is missing a token. Please request a new link in Telegram.'
        );
        return;
      }

      setStatus('submitting');

      void (async () => {
        try {
          const response = await fetch('/api/tg/session', {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token }),
          });
          const payload = (await response.json().catch(() => null)) as
            | { redirect?: unknown; error?: unknown }
            | null;

          if (
            response.ok &&
            payload &&
            typeof payload.redirect === 'string' &&
            payload.redirect.startsWith('/')
          ) {
            window.location.replace(payload.redirect);
            return;
          }

          setStatus('error');
          setMessage(
            payload && typeof payload.error === 'string'
              ? payload.error
              : 'This entrance link is invalid or has expired. Please request a new link in Telegram.'
          );
        } catch {
          setStatus('error');
          setMessage(
            'The entrance could not be completed. Please check your connection and try again.'
          );
        }
      })();
    };

    const timer = window.setTimeout(run, 0);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="text-center">
      <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-stone-400">
        Telegram entrance
      </p>
      <h1 className="mt-4 font-serif text-3xl font-light tracking-tight text-stone-900">
        Entering the Temple
      </h1>
      <p
        role="status"
        aria-live="polite"
        className="mt-6 font-serif text-base leading-7 text-stone-600"
      >
        {status === 'error'
          ? message
          : 'Verifying your one-time Telegram link and opening your profile...'}
      </p>
      {status === 'error' ? (
        <a
          href="https://t.me/Love_Temple_bot"
          className="mt-8 inline-flex rounded-full border border-stone-300 px-6 py-3 font-mono text-[10px] uppercase tracking-[0.18em] text-stone-700 transition-colors hover:border-stone-900 hover:text-stone-900"
        >
          Return to Telegram
        </a>
      ) : null}
    </div>
  );
}
