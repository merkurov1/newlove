import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TempleClient from '../TempleClient';
import { TempleLocaleProvider } from '@/components/temple/TempleLocaleProvider';
import { TEMPLE_HOME_ASSETS } from '@/lib/temple/homeAssets';
import { resolveVigilFlame } from '@/lib/vigil/flame';

const mockRouterPush = jest.fn();
const mockRouterReplace = jest.fn();

jest.mock('next/navigation', () => ({
  usePathname: () => '/temple',
  useRouter: () => ({
    push: mockRouterPush,
    back: jest.fn(),
    replace: mockRouterReplace,
    refresh: jest.fn(),
  }),
}));

jest.mock('next/link', () => {
  return function MockLink({
    href,
    children,
    ...props
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
    children: React.ReactNode;
  }) {
    return (
      <a href={href} {...props}>
        {children}
      </a>
    );
  };
});

jest.mock('next/image', () => {
  return function MockImage({
    alt,
    src,
    fill,
    priority,
    sizes,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & {
    src: string;
    fill?: boolean;
    priority?: boolean;
    sizes?: string;
  }) {
    void fill;
    void priority;
    void sizes;

    // eslint-disable-next-line @next/next/no-img-element
    return <img alt={alt} src={src} {...props} />;
  };
});

jest.mock('@/components/useIsTelegram', () => ({
  __esModule: true,
  default: jest.fn(() => false),
}));

jest.mock('@/components/telegram/useTelegramBottomButton', () => ({
  useTelegramBottomButton: jest.fn(),
}));

const useIsTelegramMock = require('@/components/useIsTelegram').default as jest.Mock;

jest.mock('@/hooks/useVigilSupporters', () => ({
  useVigilSupporters: jest.fn(),
}));

jest.mock('@/hooks/useTempleIdentity', () => ({
  __esModule: true,
  default: jest.fn(),
}));

/*
 * TempleClient only needs the single existing Pierrot entry point. Using the
 * real provider here would boot the whole conversation runtime (network,
 * onboarding, storage) inside a composition test, so the optional hook is
 * replaced with a spy while keeping the same public shape.
 */
jest.mock('@/components/pierrot/PierrotContext', () => {
  const openConversation = jest.fn();

  return {
    usePierrotOptional: () => ({ openConversation }),
    __mockOpenConversation: openConversation,
  };
});

const pierrotModule = require('@/components/pierrot/PierrotContext') as {
  __mockOpenConversation: jest.Mock;
};

const vigilSupporters = require('@/hooks/useVigilSupporters') as {
  useVigilSupporters: jest.Mock;
};
const identityModule = require('@/hooks/useTempleIdentity') as {
  default: jest.Mock;
};

function templeIdentity(overrides: Record<string, unknown> = {}) {
  return {
    displayName: '',
    source: null,
    status: 'anonymous',
    initDataPending: false,
    isLoading: false,
    error: null,
    isTelegram: false,
    refresh: jest.fn(async () => false),
    ...overrides,
  };
}

function vigilSnapshot(overrides: Record<string, unknown> = {}) {
  const lastLitAt = new Date().toISOString();

  return {
    supporterCount: 12,
    lifetimeTotal: 137,
    uniqueParticipants: 96,
    returningParticipants: 21,
    repeatRate: 0.2188,
    telegramParticipants: 60,
    supabaseParticipants: 36,
    analyticsSince: '2026-11-16T00:00:00.000Z',
    analyticsAvailable: true,
    lastLitAt,
    flameExpiresAt: new Date(Date.parse(lastLitAt) + 24 * 60 * 60 * 1000).toISOString(),
    flameLit: true,
    windowStartedAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'ready',
    error: null,
    refresh: jest.fn(async () => undefined),
    ...overrides,
  };
}

jest.mock('@/lib/tributes/analytics', () => ({
  trackTributeSupportView: jest.fn(),
  trackTributeAmountSelected: jest.fn(),
  trackTributeCheckoutCreated: jest.fn(),
  trackTributeCheckoutReturned: jest.fn(),
  trackTributePaymentAbandoned: jest.fn(),
  trackTributePaymentConfirmed: jest.fn(),
  trackTributePaymentFailed: jest.fn(),
  markTributeConfirmedOnce: jest.fn(() => false),
}));

jest.mock('@/lib/tributes/checkoutClient', () => ({
  captureTributeUtm: jest.fn(),
  createTributeCheckout: jest.fn(async () => ({
    url: 'https://checkout.stripe.com/c/pay/test',
    sessionId: 'cs_test_1234567890',
  })),
  openSecureCheckout: jest.fn(() => 'browser'),
}));

const checkoutClient = require('@/lib/tributes/checkoutClient') as {
  createTributeCheckout: jest.Mock;
  openSecureCheckout: jest.Mock;
};

jest.mock('@/lib/supabase-browser', () => ({
  createClient: () => ({
    channel: () => ({
      on() {
        return this;
      },
      subscribe() {
        return this;
      },
    }),
    removeChannel: jest.fn(),
  }),
  supabase: {
    channel: () => ({
      on() {
        return this;
      },
      subscribe() {
        return this;
      },
    }),
    removeChannel: jest.fn(),
    auth: {
      getSession: async () => ({ data: { session: null } }),
    },
  },
}));

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
    headers: {
      get: () => 'application/json',
    },
  } as unknown as Response;
}

const TRACE_DESCRIPTIONS: Record<string, string> = {
  ASH: 'Released a burden and let it go.',
  VIGIL_SPARK: 'Added a spark to the shared heart.',
  CAST: 'Completed the Cast ritual.',
  ABSOLUTION: 'Completed the Absolution ritual.',
  TRIBUTE: 'Offered a tribute to the Temple.',
  MEDITATION: 'Completed a Calm ritual.',
  WHISPER: 'Left a whisper in the Temple.',
};

function trace(index: number, eventType: string) {
  const createdAt = new Date(Date.parse('2026-11-24T12:00:00.000Z') - index * 60_000).toISOString();

  return {
    id: `trace-${index}`,
    event_type: eventType.toLowerCase(),
    canonical_type: eventType,
    category: 'ritual',
    author: index === 0 ? 'Alice' : 'Anonymous',
    description: TRACE_DESCRIPTIONS[eventType],
    public_identity: index === 0,
    message: TRACE_DESCRIPTIONS[eventType],
    created_at: createdAt,
    audio_url: null,
  };
}

function chroniclesPayload() {
  return {
    ok: true,
    events: [
      {
        id: 'chronicle-0',
        ritual: 'ASH',
        ritualLabel: 'Let It Go',
        description: 'Released a burden and let it go.',
        occurredAt: '2026-11-24T12:00:00.000Z',
        visitor: 'Alice',
      },
      {
        id: 'chronicle-1',
        ritual: 'VIGIL_SPARK',
        ritualLabel: 'Vigil',
        description: 'Added a spark to the shared heart.',
        occurredAt: '2026-11-23T11:00:00.000Z',
        visitor: null,
      },
    ],
    pageInfo: {
      nextCursor: 'next-page',
      hasMore: true,
      limit: 20,
    },
    aggregates: {
      completedRituals: 42,
      namedAuthors: 3,
      vigilSparks: 9,
      byType: { ASH: 7 },
      windowDays: 30,
      windowStart: '2026-10-25T12:00:00.000Z',
      windowEnd: '2026-11-24T12:00:00.000Z',
      truncated: false,
    },
    error: null,
  };
}

function feedPayload() {
  return {
    ok: true,
    data: [
      trace(0, 'ASH'),
      trace(1, 'VIGIL_SPARK'),
      trace(2, 'CAST'),
      trace(3, 'ABSOLUTION'),
      trace(4, 'TRIBUTE'),
      trace(5, 'MEDITATION'),
      trace(6, 'WHISPER'),
    ],
    stats: {
      completedRituals: 42,
      namedAuthors: 3,
      vigilSparks: 9,
      byType: {
        ASH: 7,
        VIGIL_SPARK: 9,
        CAST: 6,
        ABSOLUTION: 5,
        TRIBUTE: 4,
        MEDITATION: 6,
        WHISPER: 5,
      },
      windowDays: 30,
      windowStart: '2026-10-25T12:00:00.000Z',
      windowEnd: '2026-11-24T12:00:00.000Z',
      excluded: { infrastructure: 11, incomplete: 4 },
      truncated: false,
    },
    meta: {
      generatedAt: '2026-11-24T12:00:00.000Z',
      cachedAt: '2026-11-24T12:00:00.000Z',
      ttlSeconds: 60,
      traceLimit: 7,
      windowDays: 30,
      stale: false,
      cache: 'miss',
      truncated: false,
      definitions: {},
    },
    error: null,
  };
}

async function defaultFetchMock(input: RequestInfo | URL) {
  const url = String(input);

  if (url.includes('/api/temple_logs/chronicles')) {
    return jsonResponse(chroniclesPayload());
  }

  if (url.includes('/api/temple_logs')) {
    return jsonResponse(feedPayload());
  }

  if (url.includes('/api/tribute/summary')) {
    return jsonResponse({ total: 0 });
  }

  return jsonResponse({});
}

const fetchMock = jest.fn(defaultFetchMock);

beforeEach(() => {
  vigilSupporters.useVigilSupporters.mockReturnValue(vigilSnapshot());
  identityModule.default.mockReturnValue(templeIdentity());
  useIsTelegramMock.mockReturnValue(false);
  delete (window as any).Telegram;
  fetchMock.mockReset();
  fetchMock.mockImplementation(defaultFetchMock);
  checkoutClient.createTributeCheckout.mockClear();
  checkoutClient.openSecureCheckout.mockClear();
  pierrotModule.__mockOpenConversation.mockClear();
  mockRouterPush.mockClear();
  mockRouterReplace.mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe('Temple home composition', () => {
  it('renders the supplied triptych with the exact owner URLs', () => {
    render(<TempleClient />);

    expect(screen.getByTestId('temple-heart')).toHaveAttribute('src', TEMPLE_HOME_ASSETS.heart);
    expect(screen.getByTestId('temple-left-panel')).toHaveAttribute('src', TEMPLE_HOME_ASSETS.left);
    expect(screen.getByTestId('temple-right-panel')).toHaveAttribute(
      'src',
      TEMPLE_HOME_ASSETS.right
    );
    expect(screen.getByAltText('Stained-glass Angel')).toBeInTheDocument();
    expect(screen.getByAltText('Stained-glass Demon')).toBeInTheDocument();
    expect(screen.getByAltText('Shared Temple heart')).toBeInTheDocument();
  });

  it('draws the Vigil ring from the authoritative remaining window', () => {
    const { unmount } = render(<TempleClient />);

    const ring = screen.getByTestId('temple-vigil-ring');
    const litProgress = Number(ring.getAttribute('data-vigil-ring-progress'));

    expect(ring).toHaveAttribute('data-vigil-ring-state', 'lit');
    expect(litProgress).toBeGreaterThan(0.99);
    expect(litProgress).toBeLessThanOrEqual(1);

    const arc = ring.querySelector('circle:last-of-type');

    expect(arc).not.toBeNull();
    expect(Number(arc!.getAttribute('stroke-dashoffset'))).toBeCloseTo(1 - litProgress, 3);

    unmount();

    vigilSupporters.useVigilSupporters.mockReturnValue(
      vigilSnapshot({
        flameLit: false,
        lastLitAt: null,
        flameExpiresAt: null,
      })
    );

    render(<TempleClient />);

    expect(screen.getByTestId('temple-vigil-ring')).toHaveAttribute(
      'data-vigil-ring-state',
      'extinguished'
    );
    expect(screen.getByTestId('temple-vigil-ring')).toHaveAttribute(
      'data-vigil-ring-progress',
      '0.0000'
    );
  });

  it('shows no active ring while the server state is still unknown', () => {
    vigilSupporters.useVigilSupporters.mockReturnValue({
      ...vigilSnapshot(),
      status: 'loading',
      flameLit: false,
      lastLitAt: null,
      flameExpiresAt: null,
    });

    render(<TempleClient />);

    expect(screen.getByTestId('temple-vigil-ring')).toHaveAttribute(
      'data-vigil-ring-state',
      'unknown'
    );
    expect(screen.getByTestId('temple-vigil-ring')).toHaveAttribute(
      'data-vigil-ring-progress',
      '0.0000'
    );
  });

  it('opens the existing Pierrot conversation from the Sanctuary', () => {
    render(<TempleClient />);

    fireEvent.click(screen.getByTestId('temple-pierrot-cta'));

    expect(pierrotModule.__mockOpenConversation).toHaveBeenCalledTimes(1);
  });

  it('renders the exact Vigil caption, hierarchy and authoritative count', () => {
    render(<TempleClient />);

    expect(screen.getByText('VIGIL · TAP THE HEART TO KEEP WATCH')).toBeInTheDocument();
    expect(screen.getByText('THE SANCTUARY')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Digital Temple', level: 1 })).toBeInTheDocument();
    expect(
      screen.getByText('A space to be present, make a small offering, and leave a trace.')
    ).toBeInTheDocument();
    expect(screen.getByText(/12 keepers/)).toBeInTheDocument();
    expect(screen.getByText(/12 keepers/)).toHaveAttribute('data-supporter-count', '12');
  });

  it('renders the same shared flame intensity as the shared calculation', () => {
    const state = vigilSnapshot({ supporterCount: 4 });

    vigilSupporters.useVigilSupporters.mockReturnValue(state);

    render(<TempleClient />);

    const pulse = screen.getByTestId('temple-heart-pulse');
    const rendered = Number(pulse.getAttribute('data-vigil-intensity'));
    const expected = resolveVigilFlame(state, Date.now());

    expect(pulse).toHaveAttribute('data-vigil-flame-state', 'lit');
    expect(rendered).toBeCloseTo(expected.intensity, 3);
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThanOrEqual(1);
  });

  it('keeps the activity-driven heart glow on top of the reference base glow', () => {
    const state = vigilSnapshot({ supporterCount: 8 });

    vigilSupporters.useVigilSupporters.mockReturnValue(state);

    render(<TempleClient />);

    const glow = screen.getByTestId('temple-heart-glow');
    const expected = resolveVigilFlame(state, Date.now());
    const opacity = Number(glow.style.opacity);

    expect(opacity).toBeGreaterThan(0);
    expect(opacity).toBeCloseTo(Math.min(0.95, 0.2 + expected.glowOpacity * 0.75), 4);
    expect(glow.style.filter).toContain('blur(');
  });

  it('renders the activity-driven ring and aura on top of the darkened medallion', () => {
    vigilSupporters.useVigilSupporters.mockReturnValue(vigilSnapshot({ supporterCount: 12 }));

    render(<TempleClient />);

    const pulse = screen.getByTestId('temple-heart-pulse');
    const glow = screen.getByTestId('temple-heart-glow');

    expect(Number(pulse.getAttribute('data-vigil-aura-opacity'))).toBeGreaterThan(0.5);
    expect(Number(pulse.getAttribute('data-vigil-glow-alpha'))).toBeGreaterThan(0.55);
    expect(Number(pulse.getAttribute('data-vigil-glow-blur'))).toBeGreaterThanOrEqual(130);
    expect(Number(pulse.getAttribute('data-vigil-glow-spread'))).toBeGreaterThanOrEqual(20);
    expect(Number(glow.style.opacity)).toBeGreaterThan(0.5);
  });

  it('makes a crowded flame glow clearly stronger than a lone spark', () => {
    vigilSupporters.useVigilSupporters.mockReturnValue(vigilSnapshot({ supporterCount: 1 }));

    const weak = render(<TempleClient />);
    const weakPulse = screen.getByTestId('temple-heart-pulse');
    const weakGlow = {
      aura: Number(weakPulse.getAttribute('data-vigil-aura-opacity')),
      alpha: Number(weakPulse.getAttribute('data-vigil-glow-alpha')),
      blur: Number(weakPulse.getAttribute('data-vigil-glow-blur')),
      spread: Number(weakPulse.getAttribute('data-vigil-glow-spread')),
    };

    weak.unmount();

    vigilSupporters.useVigilSupporters.mockReturnValue(vigilSnapshot({ supporterCount: 10 }));

    render(<TempleClient />);
    const strongPulse = screen.getByTestId('temple-heart-pulse');
    const strongGlow = {
      aura: Number(strongPulse.getAttribute('data-vigil-aura-opacity')),
      alpha: Number(strongPulse.getAttribute('data-vigil-glow-alpha')),
      blur: Number(strongPulse.getAttribute('data-vigil-glow-blur')),
      spread: Number(strongPulse.getAttribute('data-vigil-glow-spread')),
    };

    expect(weakGlow.alpha).toBeGreaterThan(0);
    expect(strongGlow.aura).toBeGreaterThan(weakGlow.aura);
    expect(strongGlow.alpha).toBeGreaterThan(weakGlow.alpha);
    expect(strongGlow.blur).toBeGreaterThan(weakGlow.blur);
    expect(strongGlow.spread).toBeGreaterThan(weakGlow.spread);
  });

  it('turns the activity-driven glow fully off at expiry', () => {
    const lastLitAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();

    vigilSupporters.useVigilSupporters.mockReturnValue(
      vigilSnapshot({
        supporterCount: 99,
        lastLitAt,
        flameExpiresAt: new Date(Date.parse(lastLitAt) + 24 * 60 * 60 * 1000).toISOString(),
        flameLit: true,
      })
    );

    render(<TempleClient />);

    const pulse = screen.getByTestId('temple-heart-pulse');

    expect(screen.getByTestId('temple-heart-glow').style.opacity).toBe('0');
    expect(pulse).toHaveAttribute('data-vigil-glow-alpha', '0.000');
    expect(pulse).toHaveAttribute('data-vigil-glow-blur', '0');
    expect(pulse).toHaveAttribute('data-vigil-glow-spread', '0');
    expect(pulse).toHaveAttribute('data-vigil-aura-opacity', '0.000');
  });

  it('renders the heart fully off at the shared 24h expiry', () => {
    const lastLitAt = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();

    vigilSupporters.useVigilSupporters.mockReturnValue(
      vigilSnapshot({
        supporterCount: 99,
        lastLitAt,
        flameExpiresAt: new Date(Date.parse(lastLitAt) + 24 * 60 * 60 * 1000).toISOString(),
        flameLit: true,
      })
    );

    render(<TempleClient />);

    expect(screen.getByTestId('temple-heart-pulse')).toHaveAttribute(
      'data-vigil-flame-state',
      'extinguished'
    );
    expect(screen.getByTestId('temple-heart-pulse')).toHaveAttribute(
      'data-vigil-intensity',
      '0.0000'
    );
    expect(screen.getByText('Flame extinguished')).toBeInTheDocument();
  });

  it('keeps the triptych heart linked to the Vigil', () => {
    render(<TempleClient />);

    expect(screen.getByTestId('temple-heart-link')).toHaveAttribute('href', '/vigil');
  });

  it('lets an anonymous visitor tap the heart without sending a spark', () => {
    render(<TempleClient />);

    const heart = screen.getByTestId('temple-heart-link');

    expect(heart).toHaveAttribute('data-heart-auth', 'anonymous');
    expect(screen.getByText(/Tap the heart to enter the Vigil/)).toBeInTheDocument();

    fireEvent.click(heart);

    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/api/vigil/claim'))).toBe(
      false
    );
  });

  it('sends a spark only after a hold and after the server confirms it', async () => {
    jest.useFakeTimers();

    identityModule.default.mockReturnValue(
      templeIdentity({
        displayName: 'Anna',
        source: 'supabase',
        status: 'verified',
      })
    );

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('/api/vigil/claim')) {
        return jsonResponse({
          ok: true,
          record: { id: 1 },
          cooldown: { remainingMs: 86_400_000, remainingLabel: '24h' },
        });
      }

      return defaultFetchMock(input);
    });

    render(<TempleClient />);

    const heart = screen.getByTestId('temple-heart-link');

    expect(heart).toHaveAttribute('data-heart-auth', 'authenticated');
    expect(screen.getByText(/Tap to send a spark/)).toBeInTheDocument();

    fireEvent.pointerDown(heart, { button: 0 });

    await act(async () => {
      jest.advanceTimersByTime(700);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/vigil/claim',
      expect.objectContaining({ method: 'POST' })
    );
    expect(screen.getByTestId('temple-heart-spark-status')).toHaveTextContent(/Spark received/i);

    // The visual success state is not set before the POST resolves.
    expect(screen.queryByText(/Sending your spark/i)).not.toBeInTheDocument();

    jest.useRealTimers();
  });

  it('lights the shared heart with a single authenticated tap without leaving the home', async () => {
    identityModule.default.mockReturnValue(
      templeIdentity({
        displayName: 'Anna',
        source: 'supabase',
        status: 'verified',
      })
    );

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.includes('/api/vigil/claim')) {
        if (init?.method === 'GET') {
          return jsonResponse({
            authenticated: true,
            canSpark: true,
            remainingMs: 0,
          });
        }

        return jsonResponse({
          ok: true,
          record: { id: 1 },
          cooldown: { remainingMs: 86_400_000, remainingLabel: '24h' },
        });
      }

      return defaultFetchMock(input);
    });

    render(<TempleClient />);

    const heart = screen.getByTestId('temple-heart-link');

    fireEvent.click(heart);

    await waitFor(() => {
      expect(screen.getByTestId('temple-heart-spark-status')).toHaveTextContent(
        /added to the shared heart/i
      );
    });

    const claimPosts = fetchMock.mock.calls.filter(
      ([input, init]) =>
        String(input).includes('/api/vigil/claim') &&
        (init as RequestInit | undefined)?.method === 'POST'
    );

    expect(claimPosts).toHaveLength(1);
    expect(heart).toHaveAttribute('href', '/vigil');
    expect(heart).toHaveAttribute('data-spark-status', 'sent');
  });

  it('reports the shared cooldown without posting when a returning identity taps again', async () => {
    identityModule.default.mockReturnValue(
      templeIdentity({
        displayName: 'Anna',
        source: 'supabase',
        status: 'verified',
      })
    );

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('/api/vigil/claim')) {
        return jsonResponse({
          authenticated: true,
          canSpark: false,
          remainingMs: 2 * 60 * 60 * 1000,
          remainingLabel: '2h',
          lastSparkAt: new Date().toISOString(),
        });
      }

      return defaultFetchMock(input);
    });

    render(<TempleClient />);

    await waitFor(() => {
      expect(
        within(screen.getByTestId('temple-heart-link')).getByText(/Spark returns in 2h/i)
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('temple-heart-link'));

    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).includes('/api/vigil/claim') &&
          (init as RequestInit | undefined)?.method === 'POST'
      )
    ).toBe(false);
    expect(screen.getByTestId('temple-heart-spark-status')).toHaveTextContent(
      /next spark returns in 2h/i
    );
  });

  it('shows the lifetime spark total separately from 24h keepers', () => {
    render(<TempleClient />);

    expect(screen.getByTestId('temple-lifetime-total')).toHaveTextContent('137 sparks given');
    expect(screen.getByTestId('temple-lifetime-total')).toHaveAttribute(
      'data-lifetime-total',
      '137'
    );
    expect(screen.getByText(/12 keepers/)).toHaveAttribute('data-supporter-count', '12');
  });

  it('shows no success when the server rejects the held spark', async () => {
    jest.useFakeTimers();

    identityModule.default.mockReturnValue(
      templeIdentity({
        displayName: 'Anna',
        source: 'supabase',
        status: 'verified',
      })
    );

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('/api/vigil/claim')) {
        return jsonResponse({ error: 'The spark did not reach the heart.' }, 503);
      }

      return defaultFetchMock(input);
    });

    render(<TempleClient />);

    fireEvent.pointerDown(screen.getByTestId('temple-heart-link'), { button: 0 });

    await act(async () => {
      jest.advanceTimersByTime(700);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId('temple-heart-spark-status')).toHaveTextContent(/could not be sent/i);
    expect(screen.queryByText(/Spark received/i)).not.toBeInTheDocument();

    jest.useRealTimers();
  });

  it('adds a quiet entry cue without replacing the Vigil caption', () => {
    render(<TempleClient />);

    expect(screen.getByText('VIGIL · TAP THE HEART TO KEEP WATCH')).toBeInTheDocument();
    expect(screen.getByText(/Tap the heart to enter the Vigil/)).toBeInTheDocument();
  });

  it('keeps Tribute as its own group with the existing payment destinations', () => {
    render(<TempleClient />);

    const tribute = screen.getByRole('region', { name: 'Tribute' });

    expect(within(tribute).getByRole('link', { name: /support the temple/i })).toHaveAttribute(
      'href',
      '/tribute'
    );
    expect(
      within(tribute).getByRole('button', { name: /Support the Temple with \$5/ })
    ).toBeInTheDocument();
    expect(
      within(tribute).getByRole('button', { name: /Support the Temple with \$10/ })
    ).toBeInTheDocument();
    expect(
      within(tribute).getByRole('button', { name: /Support the Temple with \$25/ })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('shared-vigil-group')).toBeNull();
  });

  it('renders exactly four canonical ritual links', () => {
    render(<TempleClient />);

    const rituals = screen.getByRole('region', { name: 'Rituals' });

    expect(within(rituals).getAllByRole('link')).toHaveLength(4);
    expect(within(rituals).getByRole('link', { name: /Calm/ })).toHaveAttribute(
      'href',
      '/heartandangel/calm'
    );
    expect(within(rituals).getByRole('link', { name: /Let It Go/ })).toHaveAttribute(
      'href',
      '/heartandangel/letitgo'
    );
    expect(within(rituals).getByRole('link', { name: /Absolution/ })).toHaveAttribute(
      'href',
      '/absolution'
    );
    expect(within(rituals).getByRole('link', { name: /Cast/ })).toHaveAttribute('href', '/cast');

    expect(within(rituals).queryByRole('link', { name: /Vigil/ })).toBeNull();
    expect(within(rituals).queryByRole('link', { name: /Tribute/ })).toBeNull();
  });

  it('keeps the canonical ritual order and descriptors on every card', () => {
    render(<TempleClient />);

    const rituals = screen.getByRole('region', { name: 'Rituals' });
    const links = within(rituals).getAllByRole('link');

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/heartandangel/calm',
      '/heartandangel/letitgo',
      '/absolution',
      '/cast',
    ]);
    const expected = [
      ['I', 'Calm', 'Hold the heart gently and breathe.'],
      ['II', 'Let It Go', 'Release your burdens into the digital sky.'],
      ['III', 'Absolution', 'Confess your digital sins and receive absolution from Pierrot.'],
      ['IV', 'Cast', 'Ten questions. Are you Noise, Stone, or Void?'],
    ];

    expected.forEach(([numeral, name, description], index) => {
      const link = links[index];

      expect(link).toHaveTextContent(numeral);
      expect(link).toHaveTextContent(name);
      expect(link).toHaveTextContent(description);
      expect(link).toHaveTextContent('Enter');
      expect(link.querySelector('svg')).not.toBeNull();
      expect(link).toHaveAttribute('aria-label');
    });
    expect(links).toHaveLength(4);
  });

  it('sends the generic Support CTA to the canonical Tribute page', () => {
    render(<TempleClient />);

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('link', { name: /support the temple/i })).toHaveAttribute(
      'href',
      '/tribute'
    );
    expect(checkoutClient.createTributeCheckout).not.toHaveBeenCalled();
  });

  it('starts the existing Stripe checkout immediately for a specific amount', async () => {
    render(<TempleClient />);

    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Support the Temple with \$5/ }));

    await waitFor(() => {
      expect(checkoutClient.createTributeCheckout).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 5 })
      );
    });

    expect(checkoutClient.openSecureCheckout).toHaveBeenCalledWith(
      'https://checkout.stripe.com/c/pay/test'
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('never routes a specific amount through /tribute', async () => {
    render(<TempleClient />);

    fireEvent.click(screen.getByRole('button', { name: /Support the Temple with \$10/ }));

    await waitFor(() => {
      expect(checkoutClient.createTributeCheckout).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 10 })
      );
    });

    expect(window.location.pathname).toBe('/');
  });

  it('shows the full trace text in the DOM even when desktop rows truncate visually', async () => {
    render(<TempleClient />);

    const traces = screen.getByRole('region', { name: 'Traces' });

    await waitFor(() => {
      expect(within(traces).getByText('Released a burden and let it go.')).toBeInTheDocument();
    });

    expect(within(traces).getAllByRole('listitem')).toHaveLength(7);
    expect(within(traces).getByText(/Alice/)).toBeInTheDocument();

    const firstRow = within(traces).getAllByRole('listitem')[0];

    expect(firstRow).toHaveAttribute(
      'title',
      'Let It Go — Released a burden and let it go. — Alice'
    );
    expect(firstRow).toHaveAttribute(
      'aria-label',
      'Let It Go — Released a burden and let it go. — Alice'
    );
  });

  it('shows the server-rendered traces before the client fetch resolves', () => {
    global.fetch = jest.fn(() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;

    render(
      <TempleClient
        initialFeed={feedPayload() as unknown as Parameters<typeof TempleClient>[0]['initialFeed']}
      />
    );

    const traces = screen.getByRole('region', { name: 'Traces' });

    expect(within(traces).getByText('Released a burden and let it go.')).toBeInTheDocument();
    expect(within(traces).getAllByRole('listitem')).toHaveLength(7);
  });

  it('renders Chronicles as a readable public timeline without cache details', async () => {
    render(<TempleClient />);

    fireEvent.click(screen.getByRole('button', { name: 'Open full Chronicles' }));

    const dialog = await screen.findByRole('dialog', { name: 'Chronicles' });

    expect(within(dialog).getByText('Named pilgrims')).toBeInTheDocument();
    expect(within(dialog).getByText('Rituals kept')).toBeInTheDocument();
    expect(within(dialog).getByText('Vigil sparks')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByText('42')).toBeInTheDocument();
    });
    expect(within(dialog).getByText('9')).toBeInTheDocument();
    expect(within(dialog).getByText(/Only visitors who chose to be named/i)).toBeInTheDocument();
    expect(within(dialog).getByText('Released a burden and let it go.')).toBeInTheDocument();
    expect(within(dialog).getByText(/Alice/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/cached for/i)).toBeNull();
    expect(within(dialog).queryByText(/entry\/navigation/i)).toBeNull();
    expect(within(dialog).queryByText(/cached/i)).toBeNull();
  });

  it('opens Chronicles from the Traces heading while Refresh remains available', async () => {
    render(<TempleClient />);

    const traces = screen.getByRole('region', { name: 'Traces' });

    expect(
      within(traces).getByRole('button', {
        name: /refresh the latest temple traces/i,
      })
    ).toBeInTheDocument();

    fireEvent.click(within(traces).getByRole('button', { name: 'Open full Chronicles' }));

    expect(await screen.findByRole('dialog', { name: 'Chronicles' })).toBeInTheDocument();
  });

  it('removes the Chambers catalogue from the Sanctuary', () => {
    render(<TempleClient />);

    expect(screen.queryByRole('region', { name: 'Chambers' })).toBeNull();
    expect(screen.queryByText('Heritage')).toBeNull();
    expect(screen.queryByText('Media Archive')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Digital Temple');
    expect(screen.getByRole('heading', { name: 'Light a candle' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The last seven traces' })).toBeInTheDocument();
  });

  it('moves focus into the Chronicles dialog and restores it on Escape', async () => {
    render(<TempleClient />);

    const trigger = screen.getByRole('button', {
      name: 'Open full Chronicles',
    });

    trigger.focus();
    fireEvent.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Chronicles' });

    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', {
          name: 'Close Chronicles',
        })
      ).toHaveFocus()
    );

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Chronicles' })).toBeNull());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('renders the Russian Sanctuary and keeps every ritual route localized', () => {
    render(
      <TempleLocaleProvider language="ru">
        <TempleClient />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Цифровой храм');
    expect(screen.getByRole('region', { name: 'Ритуалы' })).toBeInTheDocument();
    expect(screen.getByText('Четыре жеста для того, что не выразить словами')).toBeInTheDocument();

    const ritualLinks = Array.from(document.querySelectorAll('a[data-ritual]')).map((link) =>
      link.getAttribute('href')
    );

    expect(ritualLinks).toEqual([
      '/ru/heartandangel/calm',
      '/ru/heartandangel/letitgo',
      '/ru/absolution',
      '/ru/cast',
    ]);

    expect(screen.queryByRole('region', { name: 'Залы' })).toBeNull();
    expect(screen.getByTestId('temple-pierrot-cta')).toHaveTextContent('Поговорить с Пьеро');
  });

  it('translates public Chronicles wording without touching visitor names', async () => {
    render(
      <TempleLocaleProvider language="ru">
        <TempleClient />
      </TempleLocaleProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Открыть полные Хроники' }));

    const dialog = await screen.findByRole('dialog', { name: 'Хроники' });

    expect(within(dialog).getByText('Отпустил бремя')).toBeInTheDocument();
    expect(within(dialog).queryByText('Released a burden and let it go.')).toBeNull();
    expect(within(dialog).getByText(/Alice/)).toBeInTheDocument();
  });

  it('renders German Sanctuary copy without falling back to English', () => {
    render(
      <TempleLocaleProvider language="de">
        <TempleClient />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Digitaler Tempel');
    expect(screen.getByRole('region', { name: 'Rituale' })).toBeInTheDocument();
    expect(screen.getByText('Vier Gesten für das, was Worte nicht halten')).toBeInTheDocument();
    expect(screen.getByText('Das Heiligtum · Digitaler Tempel')).toBeInTheDocument();
    expect(screen.getByTestId('temple-pierrot-cta')).toHaveTextContent('Mit Pierrot sprechen');
  });

  it('renders French Sanctuary copy without falling back to English', () => {
    render(
      <TempleLocaleProvider language="fr">
        <TempleClient />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Temple numérique');
    expect(screen.getByRole('region', { name: 'Rituels' })).toBeInTheDocument();
    expect(
      screen.getByText('Quatre gestes pour ce que les mots ne peuvent contenir')
    ).toBeInTheDocument();
    expect(screen.getByText('Le Sanctuaire · Temple numérique')).toBeInTheDocument();
    expect(screen.getByTestId('temple-pierrot-cta')).toHaveTextContent('Parler à Pierrot');
  });

  it('renders Spanish Sanctuary copy without falling back to English', () => {
    render(
      <TempleLocaleProvider language="es">
        <TempleClient />
      </TempleLocaleProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Templo digital');
    expect(screen.getByRole('region', { name: 'Rituales' })).toBeInTheDocument();
    expect(
      screen.getByText('Cuatro gestos para lo que las palabras no pueden contener')
    ).toBeInTheDocument();
    expect(screen.getByText('El Santuario · Templo digital')).toBeInTheDocument();
    expect(screen.getByTestId('temple-pierrot-cta')).toHaveTextContent('Hablar con Pierrot');
  });

  it('translates the server trace wording for every non-English locale', () => {
    global.fetch = jest.fn(() => new Promise<Response>(() => undefined)) as unknown as typeof fetch;

    const feed = feedPayload() as unknown as Parameters<typeof TempleClient>[0]['initialFeed'];

    const ru = render(
      <TempleLocaleProvider language="ru">
        <TempleClient initialFeed={feed} />
      </TempleLocaleProvider>
    );

    const ruTraces = screen.getByRole('region', { name: 'Следы' });
    expect(within(ruTraces).getByText('Отпустил бремя')).toBeInTheDocument();
    expect(within(ruTraces).queryByText('Released a burden and let it go.')).toBeNull();
    ru.unmount();

    const de = render(
      <TempleLocaleProvider language="de">
        <TempleClient initialFeed={feed} />
      </TempleLocaleProvider>
    );

    const deTraces = screen.getByRole('region', { name: 'Spuren' });
    expect(within(deTraces).getByText('Ließ eine Last los')).toBeInTheDocument();
    expect(within(deTraces).queryByText('Released a burden and let it go.')).toBeNull();
    de.unmount();

    const fr = render(
      <TempleLocaleProvider language="fr">
        <TempleClient initialFeed={feed} />
      </TempleLocaleProvider>
    );

    const frTraces = screen.getByRole('region', { name: 'Traces' });
    expect(within(frTraces).getByText('A déposé un fardeau')).toBeInTheDocument();
    expect(within(frTraces).queryByText('Released a burden and let it go.')).toBeNull();
    fr.unmount();

    render(
      <TempleLocaleProvider language="es">
        <TempleClient initialFeed={feed} />
      </TempleLocaleProvider>
    );

    const esTraces = screen.getByRole('region', { name: 'Huellas' });
    expect(within(esTraces).getByText('Soltó una carga')).toBeInTheDocument();
    expect(within(esTraces).queryByText('Released a burden and let it go.')).toBeNull();
  });
});

describe('Sanctuary header language control', () => {
  function renderSanctuary(language: 'en' | 'ru' | 'de' | 'fr' | 'es') {
    return render(
      <TempleLocaleProvider language={language}>
        <TempleClient />
      </TempleLocaleProvider>
    );
  }

  function headerSwitcher() {
    const header = screen.getByTestId('temple-topbar');

    return {
      header,
      switcher: within(header).getByTestId('temple-language-switcher'),
    };
  }

  it('renders EN/RU/DE/FR/ES in the browser header', () => {
    renderSanctuary('en');

    const { header, switcher } = headerSwitcher();

    expect(within(switcher).getAllByRole('link')).toHaveLength(5);
    expect(within(switcher).getByRole('link', { name: 'English (EN)' })).toHaveAttribute(
      'href',
      '/temple'
    );
    expect(within(switcher).getByRole('link', { name: 'Русский (RU)' })).toHaveAttribute(
      'href',
      '/ru/temple'
    );
    expect(within(switcher).getByRole('link', { name: 'Deutsch (DE)' })).toHaveAttribute(
      'href',
      '/de/temple'
    );
    expect(within(switcher).getByRole('link', { name: 'Français (FR)' })).toHaveAttribute(
      'href',
      '/fr/temple'
    );
    expect(within(switcher).getByRole('link', { name: 'Español (ES)' })).toHaveAttribute(
      'href',
      '/es/temple'
    );
    expect(within(header).getByRole('link', { name: 'Back to World' })).toBeInTheDocument();
  });

  it('keeps every locale in the Telegram Mini App header', () => {
    useIsTelegramMock.mockReturnValue(true);

    renderSanctuary('ru');

    const { header, switcher } = headerSwitcher();

    expect(within(switcher).getAllByRole('link')).toHaveLength(5);
    expect(within(switcher).getByRole('link', { name: 'English (EN)' })).toHaveAttribute(
      'href',
      '/temple'
    );
    expect(within(switcher).getByRole('link', { name: 'Русский (RU)' })).toHaveAttribute(
      'href',
      '/ru/temple'
    );
    expect(within(switcher).getByRole('link', { name: 'Deutsch (DE)' })).toHaveAttribute(
      'href',
      '/de/temple'
    );
    expect(within(switcher).getByRole('link', { name: 'Français (FR)' })).toHaveAttribute(
      'href',
      '/fr/temple'
    );
    expect(within(switcher).getByRole('link', { name: 'Español (ES)' })).toHaveAttribute(
      'href',
      '/es/temple'
    );

    // The Telegram branch still omits the browser-only World link, and must
    // not gain a second navigation row just to expose the language control.
    expect(within(header).queryByRole('link', { name: 'Назад в Мир' })).toBeNull();
  });

  it('keeps the language control beside the Telegram identity badge', async () => {
    useIsTelegramMock.mockReturnValue(true);
    (window as any).Telegram = {
      WebApp: {
        initDataUnsafe: {
          user: { first_name: 'Pilgrim' },
        },
      },
    };

    renderSanctuary('de');

    expect(await screen.findByText('@Pilgrim')).toBeInTheDocument();

    const { switcher } = headerSwitcher();
    expect(within(switcher).getByRole('link', { name: 'Deutsch (DE)' })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });
});

describe('Temple heart profile entry point', () => {
  function profileFetch(href: string) {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      if (String(input).includes('/api/temple/profile')) {
        return jsonResponse({ ok: true, href, created: false });
      }

      return defaultFetchMock(input);
    });
  }

  it('opens the current Supabase profile from the website Temple header', async () => {
    identityModule.default.mockReturnValue(
      templeIdentity({
        displayName: 'Anna',
        source: 'supabase',
        status: 'verified',
        getAuthToken: () => null,
      })
    );
    profileFetch('/you/anna');

    render(<TempleClient />);

    const button = screen.getByTestId('temple-heart-profile');

    expect(button).toHaveAccessibleName('Open your Heart Profile');

    fireEvent.click(button);

    await waitFor(() => {
      expect(mockRouterPush).toHaveBeenCalledWith('/you/anna');
    });

    const profileCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/api/temple/profile')
    );

    expect(profileCall).toBeDefined();
    expect(profileCall?.[1]).toMatchObject({
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      body: '{}',
    });
  });

  it('opens the current profile from the Telegram Mini App Temple header', async () => {
    useIsTelegramMock.mockReturnValue(true);
    identityModule.default.mockReturnValue(
      templeIdentity({
        displayName: 'Verified Anna',
        source: 'telegram',
        status: 'verified',
        isTelegram: true,
        getAuthToken: () => 'signed-temple-token',
      })
    );
    profileFetch('/you/tg-123456789');

    render(<TempleClient />);

    fireEvent.click(screen.getByTestId('temple-heart-profile'));

    await waitFor(() => {
      expect(mockRouterPush).toHaveBeenCalledWith('/you/tg-123456789');
    });

    const profileCall = fetchMock.mock.calls.find(([input]) =>
      String(input).includes('/api/temple/profile')
    );

    expect(profileCall?.[1]).toMatchObject({
      headers: {
        Authorization: 'Bearer signed-temple-token',
      },
    });
  });

  it('keeps browser guests in the existing login flow and returns to the Temple', () => {
    render(<TempleClient />);

    fireEvent.click(screen.getByTestId('temple-heart-profile'));

    expect(mockRouterPush).toHaveBeenCalledWith(
      '/login?next=%2Ftemple%3Fheart%3Dprofile'
    );
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/api/temple/profile')
      )
    ).toBe(false);
  });
});
