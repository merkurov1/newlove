'use client';

import { useCallback, useMemo, useState } from 'react';

import useIsTelegram from '@/components/useIsTelegram';
import { getTelegramWebApp, hapticSelection } from '@/lib/telegram/webApp';
import { performShare } from '@/lib/telegram/share';
import { localizedTemplePath } from '@/lib/i18n/config';
import type { TempleLanguage } from '@/lib/i18n/temple';
import { TEMPLE_HOME_ASSETS } from '@/lib/temple/homeAssets';

/**
 * Discreet share affordance shown only after a confirmed Vigil spark. It is
 * not an always-visible toolbar and a dismissal never interrupts the ritual.
 */
export default function VigilShare({ lang = 'en' }: { lang?: TempleLanguage }) {
  const isTelegram = useIsTelegram();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const copy = useMemo(
    () =>
      lang === 'ru'
      ? {
          button: 'Поделиться Бдением',
          copied: 'Ссылка скопирована',
          unavailable: 'Поделиться не удалось',
          shared: 'Отправлено',
          title: 'Искра послана в Храме.',
          excerpt: 'Храните Бдение вместе.',
        }
      : lang === 'de'
        ? {
            button: 'Vigil teilen',
            copied: 'Link kopiert',
            unavailable: 'Teilen nicht verfügbar',
            shared: 'Geteilt',
            title: 'Ein Funke wurde im Tempel gesandt.',
            excerpt: 'Haltet das Vigil gemeinsam.',
          }
        : {
            button: 'Share the Vigil',
            copied: 'Link copied',
            unavailable: 'Share unavailable',
            shared: 'Shared',
            title: 'A spark was sent in the Temple.',
            excerpt: 'Keep the Vigil together.',
          },
    [lang]
  );

  const share = useCallback(async () => {
    if (busy) return;

    setBusy(true);
    setMessage(null);
    hapticSelection();

    const tg = isTelegram ? getTelegramWebApp() : null;

    try {
      const outcome = await performShare({
        request: {
          kind: 'vigil',
          title: copy.title,
          url: `https://www.merkurov.love${localizedTemplePath('vigil', lang)}`,
          imageUrl: TEMPLE_HOME_ASSETS.heart,
          excerpt: copy.excerpt,
        },
        storyApi: tg,
        openTelegramLink: tg?.openLink ? (link) => tg.openLink?.(link) : undefined,
      });

      const label =
        outcome === 'copied'
          ? copy.copied
          : outcome === 'failed'
            ? copy.unavailable
            : outcome === 'dismissed'
              ? null
              : copy.shared;

      setMessage(label);
    } catch {
      setMessage(copy.unavailable);
    } finally {
      setBusy(false);
    }
  }, [busy, copy, isTelegram, lang]);

  return (
    <div className="text-center">
      <button
        type="button"
        onClick={() => void share()}
        disabled={busy}
        className="min-h-[40px] rounded-full border border-white/20 px-4 font-mono text-[10px] uppercase tracking-[.16em] opacity-70 transition hover:opacity-100 disabled:opacity-40"
      >
        {busy ? '…' : copy.button}
      </button>
      {message && (
        <p
          role="status"
          className="mt-1 font-mono text-[10px] uppercase tracking-[.12em] opacity-60"
        >
          {message}
        </p>
      )}
    </div>
  );
}
