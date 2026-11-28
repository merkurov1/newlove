import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import VigilExperience from '../VigilExperience';
import { resolveVigilFlame } from '@/lib/vigil/flame';
import { TEMPLE_HOME_ASSETS } from '@/lib/temple/homeAssets';

const push = jest.fn();

jest.mock('next/navigation', () => ({
  usePathname: () => '/vigil',
  useRouter: () => ({
    push,
    back: jest.fn(),
    replace: jest.fn(),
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
    unoptimized,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & {
    src: string;
    fill?: boolean;
    priority?: boolean;
    sizes?: string;
    unoptimized?: boolean;
  }) {
    void fill;
    void priority;
    void sizes;
    void unoptimized;

    // eslint-disable-next-line @next/next/no-img-element
    return <img alt={alt} src={src} {...props} />;
  };
});

jest.mock('@/components/TempleTopBar', () => ({
  __esModule: true,
  default: () => <div data-testid="temple-top-bar" />,
}));

jest.mock('@/components/temple/useRitualModalTimer', () => ({
  useRitualModalTimer: jest.fn(),
}));

jest.mock('@/components/telegram/useTelegramBottomButton', () => ({
  useTelegramBottomButton: jest.fn(),
}));

jest.mock('@/components/useIsTelegram', () => ({
  __esModule: true,
  default: jest.fn(() => false),
}));

jest.mock('@/components/pierrot/usePrefersReducedMotion', () => ({
  __esModule: true,
  default: () => true,
}));

jest.mock('@/hooks/useTempleIdentity', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@/hooks/useVigilSupporters', () => ({
  useVigilSupporters: jest.fn(),
}));

jest.mock('@/lib/supabase-browser', () => {
  const builder: Record<string, unknown> = {};

  Object.assign(builder, {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    gt: () => builder,
    order: () => builder,
    limit: async () => ({ data: [], error: null }),
    maybeSingle: async () => ({ data: null, error: null }),
  });

  const channel = {
    on() {
      return channel;
    },
    subscribe() {
      return channel;
    },
  };

  return {
    supabase: {
      from: () => builder,
      channel: () => channel,
      removeChannel: jest.fn(),
      auth: {
        getSession: jest.fn(async () => ({ data: { session: null } })),
        refreshSession: jest.fn(async () => ({
          data: { session: null },
          error: null,
        })),
      },
    },
  };
});

const identityModule = require('@/hooks/useTempleIdentity') as {
  default: jest.Mock;
};
const supportersModule = require('@/hooks/useVigilSupporters') as {
  useVigilSupporters: jest.Mock;
};
const useIsTelegramModule = require('@/components/useIsTelegram') as {
  default: jest.Mock;
};
const bottomButtonModule = require('@/components/telegram/useTelegramBottomButton') as {
  useTelegramBottomButton: jest.Mock;
};
const supabaseModule = require('@/lib/supabase-browser') as {
  supabase: {
    auth: {
      getSession: jest.Mock;
      refreshSession: jest.Mock;
    };
  };
};

const HOUR = 60 * 60 * 1000;

function identity(overrides: Record<string, unknown> = {}) {
  return {
    displayName: '',
    source: null,
    status: 'anonymous',
    initDataPending: false,
    isLoading: false,
    error: null,
    isTelegram: false,
    refresh: jest.fn(async () => false),
    getAuthToken: jest.fn(() => null),
    ...overrides,
  };
}

function snapshot(overrides: Record<string, unknown> = {}) {
  const lastLitAt = new Date().toISOString();

  return {
    supporterCount: 5,
    lifetimeTotal: 250,
    uniqueParticipants: 80,
    returningParticipants: 20,
    repeatRate: 0.25,
    telegramParticipants: 50,
    supabaseParticipants: 30,
    analyticsSince: '2026-11-16T09:00:00.000Z',
    analyticsAvailable: true,
    lastLitAt,
    flameExpiresAt: new Date(
      Date.parse(lastLitAt) + 24 * HOUR
    ).toISOString(),
    flameLit: true,
    windowStartedAt: new Date(Date.now() - 24 * HOUR).toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'ready',
    error: null,
    refresh: jest.fn(async () => undefined),
    ...overrides,
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
    headers: { get: () => 'application/json' },
  } as unknown as Response;
}

const fetchMock = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  push.mockReset();
  window.localStorage.clear();
  useIsTelegramModule.default.mockReturnValue(false);
  identityModule.default.mockReturnValue(identity());
  supportersModule.useVigilSupporters.mockReturnValue(snapshot());
  bottomButtonModule.useTelegramBottomButton.mockReturnValue(false);
  supabaseModule.supabase.auth.refreshSession.mockResolvedValue({
    data: { session: null },
    error: null,
  });
  supabaseModule.supabase.auth.getSession.mockResolvedValue({
    data: { session: null },
  });
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input);

    if (url.includes('/api/vigil/claim')) {
      return jsonResponse({
        authenticated: true,
        canSpark: false,
        remainingMs: HOUR,
        remainingLabel: '1h',
        lastSparkAt: new Date().toISOString(),
      });
    }

    return jsonResponse({});
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('/vigil shared flame surface', () => {
  it('runs the modal heart on the 10s Inhale/Exhale cycle', async () => {
    render(<VigilExperience presentation="modal" />);

    const heart = screen.getByTestId('vigil-heart');

    expect(heart).toHaveAttribute('data-breathing-phase', 'Inhale');
    expect(screen.getByTestId('vigil-heart-breath-label')).toHaveTextContent(
      'Inhale'
    );

    await waitFor(() => {
      expect(heart).toHaveAttribute('data-breathing-phase', 'Inhale');
      expect(screen.getByTestId('vigil-heart-breath-label')).toHaveTextContent(
        'Inhale'
      );
    });
  });

  it('keeps the page heart caption on the flame state', () => {
    render(<VigilExperience />);

    expect(screen.getByTestId('vigil-heart-state-label')).toHaveTextContent(
      'LIT'
    );
    expect(screen.queryByTestId('vigil-heart-breath-label')).toBeNull();
  });

  it('stages the ritual as an angel and the shared heart', () => {
    render(<VigilExperience />);

    expect(screen.getByText(/an angel keeps a candle/i)).toBeInTheDocument();
    expect(
      screen.getByAltText(/guardian angel keeping the candle/i)
    ).toBeInTheDocument();
    expect(screen.getByTestId('vigil-heart')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^send spark$/i })).toBeEnabled();
  });

  it('renders Send Spark as a plain text button without candle artwork', () => {
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'supabase' })
    );

    render(<VigilExperience />);

    const button = screen.getByRole('button', { name: /^send spark$/i });

    expect(button).toHaveTextContent(/^Send Spark$/);
    expect(button.childElementCount).toBe(0);
    expect(button.querySelector('img, svg, picture, canvas')).toBeNull();
  });

  it('uses only the native Telegram BottomButton for the spark action', () => {
    useIsTelegramModule.default.mockReturnValue(true);
    bottomButtonModule.useTelegramBottomButton.mockReturnValue(true);
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'telegram' })
    );

    render(<VigilExperience />);

    expect(
      screen.queryByRole('button', { name: /^send spark$/i })
    ).toBeNull();

    expect(
      bottomButtonModule.useTelegramBottomButton
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'SEND SPARK',
        visible: true,
      })
    );
  });

  it('keeps a usable in-scene fallback when a native button exists but identity is unresolved', () => {
    useIsTelegramModule.default.mockReturnValue(true);
    bottomButtonModule.useTelegramBottomButton.mockReturnValue(true);
    identityModule.default.mockReturnValue(
      identity({
        isTelegram: true,
        status: 'telegram-init-pending',
        isLoading: true,
      })
    );

    render(<VigilExperience />);

    const button = screen.getByRole('button', { name: /^send spark$/i });

    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('data-vigil-action', 'in-scene');
  });

  it('renders an in-scene fallback when the native Telegram button is unavailable', async () => {
    useIsTelegramModule.default.mockReturnValue(true);
    bottomButtonModule.useTelegramBottomButton.mockReturnValue(false);
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'telegram' })
    );

    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/api/vigil/claim')) {
          if (init?.method === 'POST') {
            return jsonResponse({
              ok: true,
              record: { id: 1 },
              cooldown: { remainingMs: 86_400_000, remainingLabel: '24h' },
            });
          }

          return jsonResponse({
            authenticated: true,
            canSpark: true,
            remainingMs: 0,
          });
        }

        return jsonResponse({});
      }
    );

    render(<VigilExperience />);

    const button = screen.getByRole('button', { name: /^send spark$/i });

    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('data-vigil-action', 'in-scene');

    fireEvent.click(button);

    await waitFor(() => {
      expect(screen.getByTestId('vigil-success')).toHaveTextContent(
        /added to the shared heart/i
      );
    });
  });

  it('keeps the in-scene Send Spark action in a browser', () => {
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'supabase' })
    );

    render(<VigilExperience />);

    expect(
      screen.getByRole('button', { name: /^send spark$/i })
    ).toBeInTheDocument();

    expect(
      bottomButtonModule.useTelegramBottomButton
    ).toHaveBeenCalledWith(
      expect.objectContaining({ visible: false })
    );
  });

  it('uses the exact Temple homepage heart artwork', () => {
    render(<VigilExperience />);

    const heart = screen.getByTestId('vigil-heart');
    const heartImage = heart.querySelector('img');

    expect(heartImage).not.toBeNull();
    expect(heartImage).toHaveAttribute('src', TEMPLE_HOME_ASSETS.heart);
  });

  it('confirms a successful spark and shows the separate lifetime total', async () => {
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'supabase' })
    );

    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/api/vigil/claim')) {
          if (init?.method === 'POST') {
            return jsonResponse({
              ok: true,
              record: { id: 1 },
              cooldown: { remainingMs: 86_400_000, remainingLabel: '24h' },
            });
          }

          return jsonResponse({
            authenticated: true,
            canSpark: true,
            remainingMs: 0,
          });
        }

        return jsonResponse({});
      }
    );

    render(<VigilExperience />);

    fireEvent.click(screen.getByRole('button', { name: /^send spark$/i }));

    await waitFor(() => {
      expect(screen.getByTestId('vigil-success')).toHaveTextContent(
        /added to the shared heart/i
      );
    });

    expect(screen.getByTestId('vigil-lifetime-total')).toHaveTextContent('250');
    expect(screen.getByTestId('vigil-lifetime-total')).toHaveAttribute(
      'data-lifetime-total',
      '250'
    );
  });

  it('uses the verified Telegram token instead of a stale Supabase session', async () => {
    identityModule.default.mockReturnValue(
      identity({
        displayName: 'Anna',
        source: 'telegram',
        getAuthToken: jest.fn(() => 'tg-token'),
      })
    );
    supabaseModule.supabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'stale-supabase-token' } },
    });

    let postedAuth: string | null = null;

    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/api/vigil/claim')) {
          if (init?.method === 'POST') {
            postedAuth = (init.headers as Record<string, string>)?.Authorization ?? null;

            return jsonResponse({
              ok: true,
              record: { id: 1 },
              cooldown: { remainingMs: 86_400_000, remainingLabel: '24h' },
            });
          }

          return jsonResponse({
            authenticated: true,
            canSpark: true,
            remainingMs: 0,
          });
        }

        return jsonResponse({});
      }
    );

    render(<VigilExperience />);

    fireEvent.click(screen.getByRole('button', { name: /^send spark$/i }));

    await waitFor(() => {
      expect(screen.getByTestId('vigil-success')).toBeInTheDocument();
    });

    expect(postedAuth).toBe('Bearer tg-token');
    expect(supabaseModule.supabase.auth.getSession).not.toHaveBeenCalled();
  });

  it('marks a Supabase session expired when the server rejects it after one refresh', async () => {
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'supabase' })
    );
    supabaseModule.supabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'expired-token' } },
    });
    supabaseModule.supabase.auth.refreshSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });

    let statusReads = 0;

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);

      if (url.includes('/api/vigil/claim')) {
        statusReads += 1;
        return jsonResponse({
          authenticated: false,
          canSpark: false,
          remainingMs: 0,
        });
      }

      return jsonResponse({});
    });

    render(<VigilExperience />);

    await waitFor(() => {
      expect(
        screen.getByRole('button', {
          name: /sign in again to send a spark/i,
        })
      ).toBeDisabled();
    });

    expect(statusReads).toBe(1);
    expect(supabaseModule.supabase.auth.refreshSession).toHaveBeenCalledTimes(
      1
    );
    expect(
      screen.getByRole('link', { name: /^sign in again$/i })
    ).toHaveAttribute('href', '/login?next=%2Fvigil');
  });

  it('renews an expired Supabase session once and retries the claim', async () => {
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'supabase' })
    );
    supabaseModule.supabase.auth.refreshSession.mockResolvedValue({
      data: { session: { access_token: 'fresh-token' } },
      error: null,
    });

    let postCount = 0;

    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/api/vigil/claim')) {
          if (init?.method === 'POST') {
            postCount += 1;

            if (postCount === 1) {
              return jsonResponse({ error: 'not authenticated' }, 401);
            }

            expect(init.headers).toEqual(
              expect.objectContaining({
                Authorization: 'Bearer fresh-token',
              })
            );

            return jsonResponse({
              ok: true,
              record: { id: 1 },
              cooldown: { remainingMs: 86_400_000, remainingLabel: '24h' },
            });
          }

          return jsonResponse({
            authenticated: true,
            canSpark: true,
            remainingMs: 0,
          });
        }

        return jsonResponse({});
      }
    );

    render(<VigilExperience />);

    fireEvent.click(screen.getByRole('button', { name: /^send spark$/i }));

    await waitFor(() => {
      expect(screen.getByTestId('vigil-success')).toHaveTextContent(
        /added to the shared heart/i
      );
    });

    expect(postCount).toBe(2);
    expect(supabaseModule.supabase.auth.refreshSession).toHaveBeenCalledTimes(
      1
    );
  });

  it('shows a recoverable expired-session state after repeated 401s', async () => {
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'supabase' })
    );
    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/api/vigil/claim')) {
          if (init?.method === 'POST') {
            return jsonResponse({ error: 'not authenticated' }, 401);
          }

          return jsonResponse({
            authenticated: true,
            canSpark: true,
            remainingMs: 0,
          });
        }

        return jsonResponse({});
      }
    );

    render(<VigilExperience />);

    fireEvent.click(screen.getByRole('button', { name: /^send spark$/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('button', {
          name: /sign in again to send a spark/i,
        })
      ).toBeDisabled();
    });

    expect(screen.getByRole('status')).toHaveTextContent(/session expired/i);
    expect(
      screen.getByRole('link', { name: /^sign in again$/i })
    ).toHaveAttribute('href', '/login?next=%2Fvigil');
  });

  it('does not start a 24h cooldown for a transient rate-limit response', async () => {
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'supabase' })
    );
    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/api/vigil/claim')) {
          if (init?.method === 'POST') {
            return jsonResponse(
              {
                error: 'Too many requests',
                message: 'Rate limit exceeded. Please try again in 30 seconds.',
                retryAfter: 30,
              },
              429
            );
          }

          return jsonResponse({
            authenticated: true,
            canSpark: true,
            remainingMs: 0,
          });
        }

        return jsonResponse({});
      }
    );

    render(<VigilExperience />);

    fireEvent.click(screen.getByRole('button', { name: /^send spark$/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(/rate limit/i);
    });

    const button = screen.getByRole('button', { name: /^send spark$/i });

    expect(button).toBeEnabled();
    expect(screen.queryByText(/returns in/i)).toBeNull();
  });

  it('recovers the action after a 5xx claim failure', async () => {
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'supabase' })
    );
    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/api/vigil/claim')) {
          if (init?.method === 'POST') {
            return jsonResponse(
              { error: 'The spark could not be transmitted.' },
              503
            );
          }

          return jsonResponse({
            authenticated: true,
            canSpark: true,
            remainingMs: 0,
          });
        }

        return jsonResponse({});
      }
    );

    render(<VigilExperience />);

    fireEvent.click(screen.getByRole('button', { name: /^send spark$/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /did not reach the heart/i
      );
    });

    const button = screen.getByRole('button', { name: /^send spark$/i });

    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-busy', 'false');
  });

  it('sends only one claim for a rapid double activation', async () => {
    identityModule.default.mockReturnValue(
      identity({ displayName: 'Anna', source: 'supabase' })
    );

    let postCount = 0;

    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/api/vigil/claim')) {
          if (init?.method === 'POST') {
            postCount += 1;

            await new Promise((resolve) => setTimeout(resolve, 20));

            return jsonResponse({
              ok: true,
              record: { id: 1 },
              cooldown: { remainingMs: 86_400_000, remainingLabel: '24h' },
            });
          }

          return jsonResponse({
            authenticated: true,
            canSpark: true,
            remainingMs: 0,
          });
        }

        return jsonResponse({});
      }
    );

    render(<VigilExperience />);

    const button = screen.getByRole('button', { name: /^send spark$/i });

    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => {
      expect(screen.getByTestId('vigil-success')).toBeInTheDocument();
    });

    expect(postCount).toBe(1);
  });

  it('renders the same intensity as the shared calculation for the same server state', async () => {
    const state = snapshot({ supporterCount: 8 });

    supportersModule.useVigilSupporters.mockReturnValue(state);

    render(<VigilExperience />);

    const heart = screen.getByTestId('vigil-heart');

    await waitFor(() => {
      expect(heart).toHaveAttribute('data-vigil-flame-state', 'lit');
    });

    const rendered = Number(heart.getAttribute('data-vigil-intensity'));
    const expected = resolveVigilFlame(state, Date.now());

    expect(rendered).toBeCloseTo(expected.intensity, 3);
    expect(rendered).toBeGreaterThan(0);
    expect(rendered).toBeLessThanOrEqual(1);
    expect(heart).toHaveAttribute('data-supporter-count', '8');
  });

  it('is fully off at the shared 24h expiry regardless of supporters', async () => {
    const lastLitAt = new Date(Date.now() - 25 * HOUR).toISOString();

    supportersModule.useVigilSupporters.mockReturnValue(
      snapshot({
        supporterCount: 99,
        lastLitAt,
        flameExpiresAt: new Date(
          Date.parse(lastLitAt) + 24 * HOUR
        ).toISOString(),
        flameLit: true,
      })
    );

    render(<VigilExperience />);

    const heart = screen.getByTestId('vigil-heart');

    await waitFor(() => {
      expect(heart).toHaveAttribute(
        'data-vigil-flame-state',
        'extinguished'
      );
    });

    expect(heart).toHaveAttribute('data-vigil-intensity', '0.0000');
    expect(screen.getByText('FLAME EXTINGUISHED')).toBeInTheDocument();
  });

  it('keeps the personal cooldown independent of the shared flame expiry', async () => {
    const lastLitAt = new Date(Date.now() - 25 * HOUR).toISOString();

    identityModule.default.mockReturnValue(
      identity({
        displayName: 'Anna',
        source: 'supabase',
      })
    );
    supportersModule.useVigilSupporters.mockReturnValue(
      snapshot({
        supporterCount: 0,
        lastLitAt,
        flameExpiresAt: new Date(
          Date.parse(lastLitAt) + 24 * HOUR
        ).toISOString(),
        flameLit: true,
      })
    );

    render(<VigilExperience />);

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Spark returns in 1h/i })
      ).toBeDisabled();
    });

    expect(screen.getByTestId('vigil-heart')).toHaveAttribute(
      'data-vigil-flame-state',
      'extinguished'
    );
  });

  it('shows a neutral Telegram waiting state instead of a Google sign-in path', () => {
    identityModule.default.mockReturnValue(
      identity({
        status: 'telegram-init-pending',
        isTelegram: true,
        initDataPending: true,
        isLoading: true,
      })
    );

    render(<VigilExperience />);

    const status = screen.getByTestId('vigil-identity');

    expect(status).toHaveAttribute(
      'data-identity-status',
      'telegram-init-pending'
    );
    expect(status).toHaveTextContent(/waiting for telegram to confirm your name/i);
    expect(screen.queryByRole('link', { name: /sign in/i })).toBeNull();
    expect(
      screen.getByRole('button', { name: /^send spark$/i })
    ).toBeEnabled();
  });

  it('shows verification progress without offering Google to Telegram users', () => {
    identityModule.default.mockReturnValue(
      identity({
        status: 'telegram-verifying',
        isTelegram: true,
        isLoading: true,
      })
    );

    render(<VigilExperience />);

    const status = screen.getByTestId('vigil-identity');

    expect(status).toHaveAttribute(
      'data-identity-status',
      'telegram-verifying'
    );
    expect(status).toHaveTextContent(/preparing your identity/i);
    expect(screen.queryByRole('link', { name: /sign in/i })).toBeNull();
  });

  it('offers Retry for failed Telegram verification, never Google', () => {
    const refresh = jest.fn(async () => false);

    identityModule.default.mockReturnValue(
      identity({
        status: 'telegram-unverified',
        isTelegram: true,
        error:
          'Telegram identity could not be verified. You can still witness the Vigil.',
        refresh,
      })
    );

    render(<VigilExperience />);

    const status = screen.getByTestId('vigil-identity');

    expect(status).toHaveAttribute(
      'data-identity-status',
      'telegram-unverified'
    );
    expect(status).toHaveTextContent(/could not be verified/i);
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /sign in/i })).toBeNull();
  });

  it('starts the existing registration flow from Send Spark for a web guest', () => {
    identityModule.default.mockReturnValue(identity({ status: 'anonymous' }));

    render(<VigilExperience />);

    fireEvent.click(screen.getByRole('button', { name: /^send spark$/i }));

    expect(push).toHaveBeenCalledWith(
      '/login?mode=register&next=%2Fvigil'
    );
    expect(window.localStorage.getItem('login_redirect_path')).toBe('/vigil');
    expect(
      fetchMock.mock.calls.filter(
        ([input, init]) =>
          String(input).includes('/api/vigil/claim') &&
          (init as RequestInit | undefined)?.method === 'POST'
      )
    ).toHaveLength(0);
  });

  it('exchanges Telegram initData from Send Spark and continues the same claim', async () => {
    useIsTelegramModule.default.mockReturnValue(true);
    const refresh = jest.fn(async () => true);

    identityModule.default.mockReturnValue(
      identity({
        isTelegram: true,
        status: 'telegram-init-pending',
        isLoading: true,
        refresh,
        getAuthToken: jest.fn(() => 'tg-token'),
      })
    );

    let postedAuth: string | null = null;

    fetchMock.mockImplementation(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);

        if (url.includes('/api/vigil/claim') && init?.method === 'POST') {
          postedAuth =
            (init.headers as Record<string, string>)?.Authorization ?? null;

          return jsonResponse({
            ok: true,
            record: { id: 1 },
            cooldown: { remainingMs: 86_400_000, remainingLabel: '24h' },
          });
        }

        return jsonResponse({});
      }
    );

    render(<VigilExperience />);

    fireEvent.click(screen.getByRole('button', { name: /^send spark$/i }));

    await waitFor(() => {
      expect(screen.getByTestId('vigil-success')).toHaveTextContent(
        /added to the shared heart/i
      );
    });

    expect(refresh).toHaveBeenCalledWith({ force: true });
    expect(postedAuth).toBe('Bearer tg-token');
    expect(push).not.toHaveBeenCalled();
  });

  it('explains a failed Telegram guest authentication instead of a silent no-op', async () => {
    useIsTelegramModule.default.mockReturnValue(true);
    const refresh = jest.fn(async () => false);

    identityModule.default.mockReturnValue(
      identity({
        isTelegram: true,
        status: 'telegram-init-pending',
        isLoading: true,
        refresh,
      })
    );

    render(<VigilExperience />);

    fireEvent.click(screen.getByRole('button', { name: /^send spark$/i }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent(
        /reopen this page from the telegram bot/i
      );
    });

    expect(refresh).toHaveBeenCalledWith({ force: true });
    expect(
      fetchMock.mock.calls.filter(
        ([input, init]) =>
          String(input).includes('/api/vigil/claim') &&
          (init as RequestInit | undefined)?.method === 'POST'
      )
    ).toHaveLength(0);
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps the ordinary browser sign-in path for anonymous web visitors', () => {
    identityModule.default.mockReturnValue(identity({ status: 'anonymous' }));

    render(<VigilExperience />);

    const status = screen.getByTestId('vigil-identity');

    expect(status).toHaveAttribute('data-identity-status', 'anonymous');
    expect(screen.getByRole('link', { name: /^sign in$/i })).toHaveAttribute(
      'href',
      '/login?next=%2Fvigil'
    );
  });

  it('keeps the same account access link inside the intercepted modal', () => {
    identityModule.default.mockReturnValue(identity({ status: 'anonymous' }));

    render(<VigilExperience presentation="modal" />);

    expect(screen.getByRole('link', { name: /^sign in$/i })).toHaveAttribute(
      'href',
      '/login?next=%2Fvigil'
    );
    expect(
      screen.getByRole('button', { name: /^send spark$/i })
    ).toBeEnabled();
  });

  it('renders the Russian Vigil with a localized sign-in return path', () => {
    identityModule.default.mockReturnValue(identity({ status: 'anonymous' }));

    render(<VigilExperience lang="ru" />);

    expect(screen.getByRole('heading', { name: 'Бдение' })).toBeInTheDocument();
    expect(
      screen.getByText('Ангел хранит свечу. Ваша искра становится светом.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Послать искру' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Войти' })).toHaveAttribute(
      'href',
      '/login?next=%2Fru%2Fvigil'
    );
  });

  it('renders the German Vigil without falling back to English system copy', () => {
    identityModule.default.mockReturnValue(identity({ status: 'anonymous' }));

    render(<VigilExperience lang="de" />);

    expect(screen.getByRole('heading', { name: 'Vigil' })).toBeInTheDocument();
    expect(
      screen.getByText('Ein Engel hütet eine Kerze. Ihr Funke wird zum Licht.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Funke senden' })).toBeEnabled();
    expect(screen.queryByText('Send Spark')).not.toBeInTheDocument();
  });
});
