import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import html2canvas from 'html2canvas';
import AbsolutionClient from '@/app/absolution/AbsolutionClient';

const logTempleEvent = jest.fn(async () => false);
const toDataURL = jest.fn(() => 'data:image/png;base64,absolution');

const mockAuthState: {
  user: Record<string, unknown> | null;
  profile: Record<string, unknown> | null;
  session: { access_token?: string } | null;
} = { user: null, profile: null, session: null };

const mockIdentityState: {
  displayName: string;
  source: 'supabase' | 'telegram' | null;
  status: string;
  isLoading: boolean;
  error: string | null;
  isTelegram: boolean;
  refresh: () => Promise<boolean>;
  getAuthToken: () => string | null;
} = {
  displayName: '',
  source: null,
  status: 'anonymous',
  isLoading: false,
  error: null,
  isTelegram: false,
  refresh: async () => false,
  getAuthToken: () => null,
};

const fetchMock = jest.fn();

jest.mock('html2canvas', () => ({
  __esModule: true,
  default: jest.fn(async () => ({ toDataURL })),
}));

jest.mock('@/components/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('@/hooks/useTempleIdentity', () => ({
  __esModule: true,
  default: () => mockIdentityState,
}));

jest.mock('@/lib/templeLogger', () => ({
  logTempleEvent: (...args: unknown[]) => logTempleEvent(...args),
}));

const html2canvasMock = html2canvas as unknown as jest.Mock;

async function advanceCeremony() {
  await act(async () => {
    jest.advanceTimersByTime(2100);
    await Promise.resolve();
  });
}

async function revealStamp() {
  await act(async () => {
    jest.advanceTimersByTime(1300);
    await Promise.resolve();
  });
}

function startCeremony() {
  fireEvent.click(
    screen.getByRole('button', { name: /RECEIVE ABSOLUTION/i })
  );
}

async function flushTrace() {
  await act(async () => {
    await Promise.resolve();
  });
}

async function flushAsync() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function sampleRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    completionKey: 'completion-key-1234567890',
    ticketNumber: 'A1B2C3D4E5',
    burdenKey: 'envy',
    displayName: 'Alice',
    schemaVersion: 1,
    issuedAt: '2026-11-30T10:00:00.000Z',
    identitySource: 'supabase',
    language: 'en',
    designVersion: 'absolution-v1',
    ...overrides,
  };
}

function absolutionPostCalls() {
  return fetchMock.mock.calls.filter(
    ([input, init]) =>
      String(input).includes('/api/absolution/records') &&
      (init as RequestInit | undefined)?.method === 'POST'
  );
}

describe('Absolution ceremony and trace status', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    logTempleEvent.mockClear();
    logTempleEvent.mockResolvedValue(false);
    html2canvasMock.mockClear();
    toDataURL.mockClear();
    window.localStorage.clear();

    mockAuthState.user = null;
    mockAuthState.profile = null;
    mockAuthState.session = null;
    mockIdentityState.displayName = '';
    mockIdentityState.source = null;
    mockIdentityState.status = 'anonymous';
    mockIdentityState.isLoading = false;
    mockIdentityState.error = null;
    mockIdentityState.isTelegram = false;
    mockIdentityState.getAuthToken = () => null;

    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, data: [] }),
    }));
    (global as unknown as { fetch: typeof fetchMock }).fetch = fetchMock;
  });

  afterEach(async () => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('completes the ceremony but never claims a trace when the write failed', async () => {
    render(<AbsolutionClient />);

    startCeremony();
    await flushTrace();

    expect(logTempleEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event_type: 'ABSOLUTION',
        message: 'Completed the Absolution ritual.',
        author: 'Anonymous',
      })
    );

    const logged = JSON.stringify(logTempleEvent.mock.calls[0][0]);

    expect(logged).not.toContain('Doomscrolling');
    expect(logged).not.toContain('confessed');
    expect(logged).not.toContain('Pilgrim');

    await advanceCeremony();

    await waitFor(() =>
      expect(
        screen.getByText(/this moment stays with you/i)
      ).toBeInTheDocument()
    );
    expect(
      screen.queryByText(/kept in the chronicle/i)
    ).not.toBeInTheDocument();
  });

  it('reports a saved trace only after persistence succeeds', async () => {
    logTempleEvent.mockResolvedValue(true);

    render(<AbsolutionClient />);

    startCeremony();
    await flushTrace();
    await advanceCeremony();

    await waitFor(() =>
      expect(screen.getByText(/kept in the chronicle/i)).toBeInTheDocument()
    );
    expect(
      screen.queryByText(/this moment stays with you/i)
    ).not.toBeInTheDocument();
  });

  it('shows processing, then the certificate, then the stamp reveal', async () => {
    logTempleEvent.mockResolvedValue(true);

    render(<AbsolutionClient />);
    startCeremony();
    await flushTrace();

    expect(
      screen.getByText(/Setting the burden down/i)
    ).toBeInTheDocument();

    await advanceCeremony();

    expect(
      screen.getByTestId('absolution-certificate')
    ).toBeInTheDocument();
    expect(screen.getByTestId('absolution-stamp')).toHaveAttribute(
      'data-visible',
      'false'
    );

    await revealStamp();

    expect(screen.getByTestId('absolution-stamp')).toHaveAttribute(
      'data-visible',
      'true'
    );
    expect(
      screen.getByRole('button', { name: /SAVE CERTIFICATE/i })
    ).toBeEnabled();
  });

  it('exports a certificate that preserves the original IMG_0947 heart seal', async () => {
    logTempleEvent.mockResolvedValue(true);
    const downloadClick = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    render(<AbsolutionClient />);
    startCeremony();
    await flushTrace();
    await advanceCeremony();
    await revealStamp();

    const certificate = screen.getByTestId('absolution-certificate');
    const stamp = screen.getByTestId('absolution-stamp');
    const stampImage = screen.getByTestId('absolution-stamp-image');

    expect(certificate).toContainElement(stamp);
    expect(stampImage).toHaveAttribute(
      'src',
      expect.stringContaining('IMG_0947.png')
    );
    expect(stampImage).toHaveAttribute('width', '480');
    expect(stampImage).toHaveAttribute('height', '640');
    const heart = screen.getByTestId('absolution-certificate-heart');

    expect(certificate).toContainElement(heart);
    expect(heart).toHaveAttribute(
      'src',
      expect.stringContaining('Heart1.png')
    );
    expect(heart).toHaveAttribute('width', '96');
    expect(heart).toHaveAttribute('height', '96');
    expect(stamp).toHaveAttribute('data-visible', 'true');

    fireEvent.click(
      screen.getByRole('button', { name: /SAVE CERTIFICATE/i })
    );

    await waitFor(() => expect(html2canvasMock).toHaveBeenCalledTimes(1));

    expect(html2canvasMock).toHaveBeenCalledWith(
      certificate,
      expect.objectContaining({
        scale: 2,
        backgroundColor: '#0c0918',
        useCORS: true,
        allowTaint: false,
      })
    );
    await waitFor(() => expect(toDataURL).toHaveBeenCalled());
    await waitFor(() => expect(downloadClick).toHaveBeenCalled());
  });

  it('shows a busy save state while the certificate export is pending', async () => {
    logTempleEvent.mockResolvedValue(true);
    let resolveCanvas: ((value: { toDataURL: () => string }) => void) | undefined;
    const downloadClick = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    html2canvasMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCanvas = resolve;
        })
    );

    render(<AbsolutionClient />);
    startCeremony();
    await flushTrace();
    await advanceCeremony();
    await revealStamp();

    fireEvent.click(
      screen.getByRole('button', { name: /SAVE CERTIFICATE/i })
    );

    const save = await screen.findByRole('button', { name: /Saving…/i });

    expect(save).toBeDisabled();
    expect(save).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      resolveCanvas?.({ toDataURL });
      await Promise.resolve();
    });

    await waitFor(() => expect(downloadClick).toHaveBeenCalled());
    expect(
      screen.getByRole('button', { name: /SAVE CERTIFICATE/i })
    ).toBeEnabled();
  });

  it('surfaces a private, inline error when the certificate cannot be exported', async () => {
    logTempleEvent.mockResolvedValue(true);
    html2canvasMock.mockRejectedValueOnce(new Error('canvas blocked'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    render(<AbsolutionClient />);
    startCeremony();
    await flushTrace();
    await advanceCeremony();
    await revealStamp();

    fireEvent.click(
      screen.getByRole('button', { name: /SAVE CERTIFICATE/i })
    );

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /certificate could not be saved/i
      )
    );
    expect(
      screen.getByRole('button', { name: /SAVE CERTIFICATE/i })
    ).toBeEnabled();
    expect(consoleError).toHaveBeenCalled();
  });

  it('resets the ritual back to confession', async () => {
    logTempleEvent.mockResolvedValue(true);

    render(<AbsolutionClient />);
    startCeremony();
    await flushTrace();
    await advanceCeremony();
    await revealStamp();

    fireEvent.click(
      screen.getByRole('button', { name: /Start a new absolution/i })
    );

    expect(
      screen.getByRole('button', { name: /RECEIVE ABSOLUTION/i })
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('absolution-certificate')
    ).not.toBeInTheDocument();
    expect(logTempleEvent).toHaveBeenCalledTimes(1);
  });

  it('clears ceremony timers when the ritual closes', () => {
    const { unmount } = render(<AbsolutionClient />);

    startCeremony();

    expect(jest.getTimerCount()).toBeGreaterThan(0);

    unmount();

    expect(jest.getTimerCount()).toBe(0);
  });

  it('explains that the certificate is private and only completion is public', () => {
    render(<AbsolutionClient />);

    const note = screen.getByTestId('absolution-privacy');

    expect(note).toHaveTextContent(/name and burden stay on this certificate/i);
    expect(note).toHaveTextContent(/Only the ceremony itself joins/i);
  });

  it('keeps the canonical standalone page mode as the default night chapel', () => {
    const { container } = render(<AbsolutionClient />);
    const page = container.querySelector('.absolution-page');

    expect(page).toHaveAttribute('data-absolution-variant', 'page');
    expect(page).toHaveAttribute('data-absolution-surface', 'night-chapel');
    expect(page).toHaveAttribute('data-temple-theme', 'dark');
    expect(page).not.toHaveClass('absolution-page--modal');
    expect(screen.getByTestId('absolution-grain')).toBeInTheDocument();
  });

  it('renders a compact modal variant without the standalone top bar or inner dialog', () => {
    const { container } = render(<AbsolutionClient variant="modal" />);
    const page = container.querySelector('.absolution-page');

    expect(page).toHaveAttribute('data-absolution-variant', 'modal');
    expect(page).toHaveAttribute('data-absolution-surface', 'lamplight');
    expect(page).toHaveClass('absolution-page--modal');
    expect(page).not.toHaveAttribute('data-temple-theme');
    expect(container.querySelector('[data-testid="absolution-grain"]')).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /Back to Temple/i })
    ).not.toBeInTheDocument();
  });

  it('keeps an anonymous ceremony local-only with no private write attempt', async () => {
    logTempleEvent.mockResolvedValue(true);

    render(<AbsolutionClient />);
    startCeremony();
    await flushAsync();
    await advanceCeremony();

    expect(
      screen.getByText(/Local certificate only/i)
    ).toBeInTheDocument();
    expect(absolutionPostCalls()).toHaveLength(0);
  });

  it('saves a verified Supabase certificate only after the server confirms', async () => {
    logTempleEvent.mockResolvedValue(true);
    mockAuthState.session = { access_token: 'supabase-access-token' };
    mockIdentityState.status = 'verified';
    mockIdentityState.source = 'supabase';
    mockIdentityState.displayName = 'Alice';

    fetchMock.mockImplementation(async (input, init) => {
      if (
        String(input).includes('/api/absolution/records') &&
        (init as RequestInit | undefined)?.method === 'POST'
      ) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            ok: true,
            data: sampleRecord(),
            replay: false,
          }),
        };
      }

      return { ok: true, status: 200, json: async () => ({ ok: true, data: [] }) };
    });

    render(<AbsolutionClient />);
    startCeremony();
    await flushAsync();
    await advanceCeremony();

    expect(
      screen.getByText(/Saved to your private history/i)
    ).toBeInTheDocument();

    const posts = absolutionPostCalls();
    expect(posts).toHaveLength(1);

    const [, init] = posts[0] as [string, RequestInit];
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer supabase-access-token',
    });

    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    const publicCall = logTempleEvent.mock.calls[0][0] as Record<string, unknown>;

    expect(body).toMatchObject({
      burdenKey: 'doomscroll',
      displayName: 'Alice',
      completionKey: publicCall.completionKey,
    });
    expect(body).not.toHaveProperty('userId');
    expect(body).not.toHaveProperty('identityKey');
    expect(body).not.toHaveProperty('telegramId');
  });

  it('uses the signed Telegram token as a bearer fallback', async () => {
    logTempleEvent.mockResolvedValue(true);
    mockAuthState.session = null;
    mockIdentityState.status = 'verified';
    mockIdentityState.source = 'telegram';
    mockIdentityState.displayName = 'Anna';
    mockIdentityState.getAuthToken = () => 'signed-telegram-token';

    fetchMock.mockImplementation(async (input, init) => {
      if (
        String(input).includes('/api/absolution/records') &&
        (init as RequestInit | undefined)?.method === 'POST'
      ) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            ok: true,
            data: sampleRecord({
              displayName: 'Anna',
              identitySource: 'telegram',
              completionKey: (
                JSON.parse(String((init as RequestInit).body)) as Record<string, unknown>
              ).completionKey,
            }),
            replay: false,
          }),
        };
      }

      return { ok: true, status: 200, json: async () => ({ ok: true, data: [] }) };
    });

    render(<AbsolutionClient />);
    startCeremony();
    await flushAsync();
    await advanceCeremony();

    const [firstPost] = absolutionPostCalls() as [string, RequestInit][];

    expect(firstPost[1].headers).toMatchObject({
      Authorization: 'Bearer signed-telegram-token',
    });
    expect(
      screen.getByText(/Saved to your private history/i)
    ).toBeInTheDocument();
    expect(logTempleEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        completionKey: expect.any(String),
        bearerToken: 'signed-telegram-token',
      })
    );
  });

  it('keeps a verified Telegram cookie session on the cookie path', async () => {
    logTempleEvent.mockResolvedValue(true);
    mockAuthState.session = null;
    mockIdentityState.status = 'verified';
    mockIdentityState.source = 'telegram';
    mockIdentityState.displayName = 'Anna';
    mockIdentityState.getAuthToken = () => null;

    fetchMock.mockImplementation(async (input, init) => {
      if (
        String(input).includes('/api/absolution/records') &&
        (init as RequestInit | undefined)?.method === 'POST'
      ) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            ok: true,
            data: sampleRecord({
              displayName: 'Anna',
              identitySource: 'telegram',
            }),
            replay: false,
          }),
        };
      }

      return { ok: true, status: 200, json: async () => ({ ok: true, data: [] }) };
    });

    render(<AbsolutionClient />);
    startCeremony();
    await flushAsync();
    await advanceCeremony();

    const [post] = absolutionPostCalls() as [string, RequestInit][];

    expect(post[1].headers).not.toHaveProperty('Authorization');
    expect(
      screen.getByText(/Saved to your private history/i)
    ).toBeInTheDocument();
  });

  it('does not write a private record for an unverified Telegram identity', async () => {
    logTempleEvent.mockResolvedValue(true);
    mockAuthState.session = null;
    mockIdentityState.status = 'telegram-unverified';
    mockIdentityState.source = null;
    mockIdentityState.isTelegram = true;
    mockIdentityState.error = 'Telegram could not be verified';
    mockIdentityState.getAuthToken = () => null;

    render(<AbsolutionClient />);
    startCeremony();
    await flushAsync();
    await advanceCeremony();

    expect(
      screen.getByText(/Local certificate only/i)
    ).toBeInTheDocument();
    expect(absolutionPostCalls()).toHaveLength(0);
  });

  it('retries a failed private save with the same completion key', async () => {    logTempleEvent.mockResolvedValue(true);
    mockAuthState.session = { access_token: 'supabase-access-token' };
    mockIdentityState.status = 'verified';
    mockIdentityState.source = 'supabase';
    mockIdentityState.displayName = 'Alice';

    let postAttempt = 0;

    fetchMock.mockImplementation(async (input, init) => {
      if (
        String(input).includes('/api/absolution/records') &&
        (init as RequestInit | undefined)?.method === 'POST'
      ) {
        postAttempt += 1;

        if (postAttempt === 1) {
          return {
            ok: false,
            status: 503,
            json: async () => ({ ok: false, error: 'unavailable' }),
          };
        }

        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, data: sampleRecord(), replay: true }),
        };
      }

      return { ok: true, status: 200, json: async () => ({ ok: true, data: [] }) };
    });

    render(<AbsolutionClient />);
    startCeremony();
    await flushAsync();
    await advanceCeremony();

    expect(
      screen.getByText(/Could not reach your private history/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Retry saving/i }));
    await flushAsync();

    expect(
      screen.getByText(/Saved to your private history/i)
    ).toBeInTheDocument();

    const posts = absolutionPostCalls() as [string, RequestInit][];
    const keys = posts.map(
      ([, init]) =>
        (JSON.parse(String(init.body)) as Record<string, unknown>).completionKey
    );

    expect(posts).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it('recovers a pending completion after refresh without repeating the ritual', async () => {
    logTempleEvent.mockResolvedValue(true);
    mockAuthState.session = { access_token: 'supabase-access-token' };
    mockIdentityState.status = 'verified';
    mockIdentityState.source = 'supabase';
    mockIdentityState.displayName = 'Mira';

    const completionKey = 'pending-completion-key-123456';
    const pending = {
      version: 1,
      completionKey,
      ticketNumber: 'PENDING1',
      burdenKey: 'envy',
      displayName: 'Mira',
      // Keep the recovery fixture fresh so the test remains valid as the
      // pending-copy retention window advances.
      startedAt: new Date(Date.now() - 60_000).toISOString(),
      publicStatus: 'saved',
      record: null,
    };

    window.localStorage.setItem(
      'temple:absolution:pending:v1',
      JSON.stringify(pending)
    );

    fetchMock.mockImplementation(async (input, init) => {
      if (
        String(input).includes('/api/absolution/records') &&
        (init as RequestInit | undefined)?.method === 'POST'
      ) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            data: sampleRecord({
              completionKey,
              displayName: 'Mira',
              issuedAt: '2026-11-30T09:00:05.000Z',
            }),
            replay: true,
          }),
        };
      }

      return { ok: true, status: 200, json: async () => ({ ok: true, data: [] }) };
    });

    render(<AbsolutionClient />);
    await flushAsync();

    expect(screen.getByTestId('absolution-certificate')).toBeInTheDocument();
    expect(screen.getByText('Mira')).toBeInTheDocument();
    expect(
      screen.getByText(/Saved to your private history/i)
    ).toBeInTheDocument();

    const [post] = absolutionPostCalls() as [string, RequestInit][];
    expect(JSON.parse(String(post[1].body))).toMatchObject({
      completionKey,
      burdenKey: 'envy',
      displayName: 'Mira',
    });
    expect(logTempleEvent).not.toHaveBeenCalled();
  });

  it('lists only the verified identity history and reopens a certificate', async () => {
    mockAuthState.session = { access_token: 'supabase-access-token' };
    mockIdentityState.status = 'verified';
    mockIdentityState.source = 'supabase';
    mockIdentityState.displayName = 'Alice';

    fetchMock.mockImplementation(async (input, init) => {
      if (
        String(input).includes('/api/absolution/records') &&
        (init as RequestInit | undefined)?.method !== 'POST'
      ) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, data: [sampleRecord()] }),
        };
      }

      return { ok: true, status: 200, json: async () => ({ ok: true, data: [] }) };
    });

    render(<AbsolutionClient />);
    await flushAsync();

    expect(screen.getByText(/Your private absolutions/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Open certificate A1B2C3D4E5/i })
    );

    expect(screen.getByTestId('absolution-certificate')).toBeInTheDocument();
    expect(
      screen.getByText(/Envy: following others' success too closely/i)
    ).toBeInTheDocument();
    expect(absolutionPostCalls()).toHaveLength(0);
  });

  it('opens a saved certificate directly from the profile record link', async () => {
    const record = sampleRecord({
      ticketNumber: 'PROFILE123',
      displayName: 'Mira',
      issuedAt: '2026-11-30T09:00:05.000Z',
    });

    window.history.replaceState({}, '', `/absolution?record=${record.id}`);
    mockAuthState.session = { access_token: 'supabase-access-token' };
    mockIdentityState.status = 'verified';
    mockIdentityState.source = 'supabase';
    mockIdentityState.displayName = 'Alice';

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);

      if (url.includes(`/api/absolution/records?id=${record.id}`)) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ok: true, data: record }),
        };
      }

      return { ok: true, status: 200, json: async () => ({ ok: true, data: [] }) };
    });

    render(<AbsolutionClient />);
    await flushAsync();

    await waitFor(() =>
      expect(screen.getByTestId('absolution-certificate')).toBeInTheDocument()
    );
    expect(screen.getByText('Mira')).toBeInTheDocument();
    expect(screen.getByText('#PROFILE123')).toBeInTheDocument();
    expect(absolutionPostCalls()).toHaveLength(0);

    window.history.replaceState({}, '', '/absolution');
  });
});
