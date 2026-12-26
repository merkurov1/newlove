import { readPierrotTributeAttribution } from '@/lib/pierrot/orderAttribution';
import { utmRequestField } from '@/lib/analytics/utm';

export type TributeCheckoutRequest = {
  amount: number;
  donorName?: string;
  message?: string;
  /** Explicit consent to show the donor name in the public chronicle. */
  publicIdentity?: boolean;
  /** The current query string, used only for opaque Pierrot attribution. */
  search?: string | null;
  /** Return the checkout to the same localized Tribute page. */
  locale?: 'en' | 'ru' | 'de' | 'fr' | 'es';
  /** Where support was asked for, e.g. `ritual_complete:calm`. Attribution only. */
  source?: string;
};

const UTM_KEYS = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
] as const;
const UTM_STORAGE_KEY = 'temple:tribute:utm';

function utmFromSearch(search: string | null | undefined): Record<string, string> {
  const utm: Record<string, string> = {};
  if (!search) return utm;
  try {
    const params = new URLSearchParams(search);
    for (const key of UTM_KEYS) {
      const value = params.get(key)?.trim().slice(0, 100);
      if (value) utm[key] = value;
    }
  } catch {
    // A malformed query string must never block a tribute.
  }
  return utm;
}

/**
 * Remembers landing UTMs for the session, so attribution survives the walk
 * from the Temple door (where campaign links land) into a ritual and only
 * then to checkout. First touch wins; later parameters never overwrite it.
 */
export function captureTributeUtm(search: string | null | undefined): void {
  if (typeof window === 'undefined') return;
  const utm = utmFromSearch(search);
  if (Object.keys(utm).length === 0) return;
  try {
    if (!window.sessionStorage.getItem(UTM_STORAGE_KEY)) {
      window.sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(utm));
    }
  } catch {
    // Attribution is best effort; checkout must never depend on storage.
  }
}

function readCapturedUtm(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(
      window.sessionStorage.getItem(UTM_STORAGE_KEY) || '{}'
    ) as Record<string, unknown>;
    const utm: Record<string, string> = {};
    for (const key of UTM_KEYS) {
      const value = parsed[key];
      if (typeof value === 'string' && value.trim()) {
        utm[key] = value.trim().slice(0, 100);
      }
    }
    return utm;
  } catch {
    return {};
  }
}

export type TributeCheckout = {
  url: string;
  sessionId: string | null;
};

type CheckoutResponse = {
  url?: unknown;
  sessionId?: unknown;
  error?: unknown;
  message?: unknown;
};

type TelegramWebApp = {
  initData?: string;
  initDataUnsafe?: { user?: unknown };
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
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
 * The Telegram SDK can be present on the normal web page too. Only treat it as
 * the Mini App bridge when Telegram actually supplied init data; otherwise a
 * regular browser must perform a normal same-tab navigation instead of a
 * popup that would lose the Temple page.
 */
function isTelegramMiniApp(tg: TelegramWebApp | null): tg is TelegramWebApp {
  return Boolean(tg?.initData || tg?.initDataUnsafe?.user);
}

/**
 * Creates a Stripe Checkout session through the existing server route.
 *
 * The amount is sent for convenience only: `/api/tribute/checkout` re-validates
 * it with `toTributeCents` before the Stripe API is called. This helper never
 * treats a browser response as payment proof — the visitor must still confirm
 * on Stripe's hosted page, and the server/webhook verifies the result.
 */
export async function createTributeCheckout({
  amount,
  donorName = 'Pilgrim',
  message = 'Tribute to the Digital Temple',
  publicIdentity = false,
  search = null,
  locale = 'en',
  source,
}: TributeCheckoutRequest): Promise<TributeCheckout> {
  const attribution = readPierrotTributeAttribution(search);
  captureTributeUtm(search);
  const utm = { ...utmFromSearch(search), ...readCapturedUtm() };

  const response = await fetch('/api/tribute/checkout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(amount * 100) / 100,
      currency: 'usd',
      donor_name: donorName,
      message,
      public_identity: publicIdentity === true,
      locale,
      ...(source ? { source } : {}),
      ...utm,
      ...(attribution ? { pierrotAttribution: attribution } : {}),
      ...utmRequestField(search),
    }),
  });

  let data: CheckoutResponse = {};

  if (response.headers.get('content-type')?.includes('application/json')) {
    data = (await response.json().catch(() => ({}))) as CheckoutResponse;
  } else {
    const text = await response.text().catch(() => '');
    data = { error: text || 'Invalid server response.' };
  }

  if (!response.ok) {
    throw new Error(
      typeof data.error === 'string' && data.error
        ? data.error
        : typeof data.message === 'string' && data.message
          ? data.message
          : `Payment gateway busy (${response.status}). Try again.`
    );
  }

  if (typeof data.url !== 'string' || !data.url) {
    throw new Error('Payment link generation failed.');
  }

  return {
    url: data.url,
    sessionId:
      typeof data.sessionId === 'string' && data.sessionId
        ? data.sessionId
        : null,
  };
}

/**
 * Hands the confirmed checkout URL to the browser. Telegram uses its native
 * openLink bridge when available so the Mini App keeps a return path; every
 * other environment performs a normal top-level navigation.
 */
export function openSecureCheckout(url: string): 'telegram' | 'browser' {
  const tg = getTelegramWebApp();

  if (isTelegramMiniApp(tg) && tg?.openLink) {
    try {
      tg.openLink(url, { try_instant_view: false });
      return 'telegram';
    } catch {
      // Fall through to a normal navigation if the bridge throws.
    }
  }

  if (typeof window !== 'undefined') {
    window.location.assign(url);
  }

  return 'browser';
}
