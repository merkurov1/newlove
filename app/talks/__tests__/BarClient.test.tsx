import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import BarClient from '../BarClient';

jest.mock('next/image', () => {
  return function MockImage(props: React.ImgHTMLAttributes<HTMLImageElement>) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img alt={props.alt ?? ''} src={props.src ?? ''} />;
  };
});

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

const reportId = '55555555-5555-4555-8555-555555555555';
const targetUserId = '22222222-2222-4222-8222-222222222222';

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  });
}

function statePayload(overrides: Record<string, unknown> = {}) {
  return {
    me: null,
    seats: [
      {
        id: 1,
        occupied: true,
        name: null,
        initials: 'А',
        mine: false,
      },
      { id: 2, occupied: false, name: null, initials: null, mine: false },
    ],
    messages: [],
    piero: { awake: true, thinking: false, limited: false },
    pokes: [],
    full: false,
    ...overrides,
  };
}

function adminPayload() {
  const now = new Date().toISOString();
  return {
    reports: [
      {
        id: reportId,
        reporterId: 'reporter-1',
        reporterName: 'Иван',
        targetUserId,
        targetName: 'Ольга',
        targetSeatId: 4,
        messageId: '66666666-6666-4666-8666-666666666666',
        messageBody: 'Ты мне надоел',
        messageAuthorName: 'Ольга',
        messageCreatedAt: now,
        messageSeatId: 4,
        reason: 'грубость у стойки',
        createdAt: now,
        resolvedAt: null,
        resolution: null,
      },
    ],
    seats: [
      {
        id: 4,
        userId: targetUserId,
        name: 'Ольга',
        takenAt: now,
        lastSeenAt: now,
        fresh: true,
      },
    ],
    bans: [
      {
        userId: '44444444-4444-4444-8444-444444444444',
        name: 'Пётр',
        until: null,
        reason: 'спам',
        createdAt: now,
        active: true,
      },
    ],
    ops: {
      occupancy: { occupied: 1, total: 15 },
      sessions: { active: 1 },
      piero: {
        state: 'awake',
        awake: true,
        thinking: false,
        limited: false,
        limitedReason: null,
        thinkingSince: null,
        lastSilenceAt: null,
        callsThisHour: 2,
        hourStartedAt: now,
        spentTodayUsd: 0.25,
        day: now.slice(0, 10),
        limits: { model: 'deepseek/deepseek-chat', maxCallsPerHour: 30, dailyBudgetUsd: 1 },
        lastCallAt: now,
        lastSuccessAt: now,
        lastErrorAt: now,
        lastErrorCode: 'http_503',
        modelConfigured: true,
      },
      moderation: { unresolvedReports: 1, activeBans: 1 },
      recentActivity: {
        messages: [
          {
            id: 'm1',
            kind: 'guest',
            seatId: 4,
            name: 'Ольга',
            body: 'Ты мне надоел',
            createdAt: now,
          },
        ],
      },
    },
  };
}

function installFetch(options: {
  state?: Record<string, unknown>;
  admin?: Record<string, unknown>;
  calls?: Array<{ url: string; method: string; body: unknown }>;
}) {
  const calls = options.calls ?? [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    let parsed: unknown = null;
    if (typeof init?.body === 'string') {
      try {
        parsed = JSON.parse(init.body);
      } catch {
        parsed = init.body;
      }
    }
    calls.push({ url, method, body: parsed });
    if (url === '/api/talks/state') {
      return jsonResponse(options.state ?? statePayload());
    }
    if (url === '/api/talks/admin') {
      if (method === 'GET') {
        return jsonResponse(options.admin ?? adminPayload());
      }
      return jsonResponse({ ok: true });
    }
    if (url === '/api/talks/heartbeat') {
      return jsonResponse({ ok: true, seatId: 1 });
    }
    return jsonResponse({ ok: true });
  }) as unknown as typeof fetch;
  return calls;
}

beforeEach(() => {
  window.localStorage.clear();
  jest.restoreAllMocks();
});

describe('BarClient', () => {
  it('shows occupied seats for anonymous visitors and switches interface language', async () => {
    installFetch({});
    render(<BarClient />);

    await waitFor(() => {
      expect(screen.getByText('В баре 1 / 15')).toBeInTheDocument();
    });
    expect(screen.queryByText('Анна')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'EN' }));
    expect(screen.getByRole('heading', { name: "Pierrot's" })).toBeInTheDocument();
    expect(screen.getByText('In the bar 1 / 15')).toBeInTheDocument();
    expect(screen.getByText('Open · it is always night here')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'DE' }));
    expect(screen.getByRole('heading', { name: 'Bei Pierrot' })).toBeInTheDocument();
    expect(screen.getByText('Im Bar 1 / 15')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'FR' }));
    expect(screen.getByRole('heading', { name: 'Chez Pierrot' })).toBeInTheDocument();
    expect(screen.getByText('Au bar 1 / 15')).toBeInTheDocument();
  });

  it('renders admin reports with real names/context, occupied seats, ops and resolves reports', async () => {
    const calls: Array<{ url: string; method: string; body: unknown }> = [];
    installFetch({
      calls,
      state: statePayload({
        me: {
          id: 'admin-1',
          name: 'Антон',
          seatId: 1,
          isAdmin: true,
          banned: false,
        },
        seats: [
          { id: 1, occupied: true, name: 'Антон', initials: 'А', mine: true },
          { id: 4, occupied: true, name: 'Ольга', initials: 'О', mine: false },
        ],
      }),
    });
    render(<BarClient />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Админка бара' })).toBeInTheDocument();
    });
    expect(screen.queryByPlaceholderText(/Ссылка YouTube/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Настройки телевизора' }));
    expect(screen.getByPlaceholderText(/Ссылка YouTube/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Управление плеером/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть настройки' }));
    expect(screen.queryByPlaceholderText(/Ссылка YouTube/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Админка бара' }));

    await waitFor(() => {
      expect(screen.getByText(/Иван → Ольга/)).toBeInTheDocument();
    });
    expect(screen.getByText('грубость у стойки')).toBeInTheDocument();
    expect(screen.getAllByText(/Ты мне надоел/).length).toBeGreaterThan(0);
    expect(screen.getByText('За стойкой · 1 / 15')).toBeInTheDocument();
    expect(screen.getByText('Пётр')).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 30 вызовов/)).toBeInTheDocument();
    expect(screen.getByText(/сбой http_503/)).toBeInTheDocument();
    expect(screen.queryByText(/Кто-то/)).not.toBeInTheDocument();
    expect(screen.queryByText(/нет userId/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    await waitFor(() => {
      expect(
        calls.some(
          (call) =>
            call.url === '/api/talks/admin' &&
            call.method === 'POST' &&
            (call.body as { action?: string; reportId?: string })?.action === 'resolve' &&
            (call.body as { reportId?: string })?.reportId === reportId
        )
      ).toBe(true);
    });
  });

  it('toggles fullscreen from the local bar header', async () => {
    installFetch({});
    let fullscreenElement: Element | null = null;
    const requestFullscreen = jest.fn(async () => {
      fullscreenElement = document.documentElement;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    const exitFullscreen = jest.fn(async () => {
      fullscreenElement = null;
      document.dispatchEvent(new Event('fullscreenchange'));
    });
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => fullscreenElement,
    });
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: requestFullscreen,
    });
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreen,
    });

    try {
      render(<BarClient />);

      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Во весь экран' })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: 'Во весь экран' }));
      await waitFor(() => expect(requestFullscreen).toHaveBeenCalledTimes(1));
      await waitFor(() => {
        expect(
          screen.getByRole('button', { name: 'Выйти из полноэкранного режима' })
        ).toHaveAttribute('aria-pressed', 'true');
      });

      fireEvent.click(screen.getByRole('button', { name: 'Выйти из полноэкранного режима' }));
      await waitFor(() => expect(exitFullscreen).toHaveBeenCalledTimes(1));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Во весь экран' })).toHaveAttribute(
          'aria-pressed',
          'false'
        );
      });
    } finally {
      Reflect.deleteProperty(document, 'fullscreenElement');
      Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
      Reflect.deleteProperty(document, 'exitFullscreen');
    }
  });

  it('hides expired replicas while keeping fresh ones in the room', async () => {
    const now = Date.now();
    installFetch({
      state: statePayload({
        me: {
          id: 'user-1',
          name: 'Анна',
          seatId: 1,
          isAdmin: false,
          banned: false,
        },
        seats: [
          { id: 1, occupied: true, name: 'Анна', initials: 'А', mine: true },
          { id: 2, occupied: true, name: 'Ольга', initials: 'О', mine: false },
        ],
        messages: [
          {
            id: 'old',
            seatId: 2,
            kind: 'guest',
            body: 'старая реплика',
            name: 'Ольга',
            createdAt: new Date(now - 120_000).toISOString(),
          },
          {
            id: 'new',
            seatId: 2,
            kind: 'guest',
            body: 'свежая реплика',
            name: 'Ольга',
            createdAt: new Date(now - 5_000).toISOString(),
          },
        ],
      }),
    });
    render(<BarClient />);

    await waitFor(() => {
      expect(screen.getAllByText('свежая реплика').length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('старая реплика')).not.toBeInTheDocument();
  });

  it('shows the TV wall, board and chat without seat numbers or Pierrot in chat', async () => {
    const now = Date.now();
    installFetch({
      state: statePayload({
        me: { id: 'user-1', name: 'Анна', seatId: 1, isAdmin: false, banned: false },
        seats: [
          { id: 1, occupied: true, name: 'Анна', initials: 'А', mine: true },
          { id: 2, occupied: true, name: 'Ольга', initials: 'О', mine: false },
        ],
        messages: [
          {
            id: 'g1',
            seatId: 2,
            kind: 'guest',
            body: 'привет залу',
            name: 'Ольга',
            createdAt: new Date(now - 5_000).toISOString(),
          },
          {
            id: 'p1',
            seatId: null,
            kind: 'piero',
            body: 'Доброй ночи, садись',
            name: 'Пьеро',
            createdAt: new Date(now - 4_000).toISOString(),
          },
        ],
        tv: { kind: 'live', videoId: 'abcDEF123_-', playlistId: null, updatedAt: null },
        board: [
          {
            id: 'b1',
            kind: 'notice',
            body: 'Ищу попутчика в аэропорт',
            name: 'Ольга',
            mine: false,
            createdAt: new Date(now - 60_000).toISOString(),
            expiresAt: new Date(now + 3 * 86_400_000).toISOString(),
          },
        ],
      }),
    });
    render(<BarClient />);

    await waitFor(() => {
      expect(screen.getByText('привет залу')).toBeInTheDocument();
    });
    // Pierrot speaks in the scene, once — never duplicated into the chat.
    expect(screen.getAllByText(/Доброй ночи, садись/)).toHaveLength(1);
    expect(screen.queryByText(/место 2/)).not.toBeInTheDocument();
    expect(screen.queryByText('Ищу попутчика в аэропорт')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Новости и доска' }));
    expect(screen.getByText('Ищу попутчика в аэропорт')).toBeVisible();
    expect(screen.getByText(/DAWN \/\/ ETA ∞/)).toBeInTheDocument();
    const frame = document.querySelector('iframe');
    expect(frame?.getAttribute('src')).toContain('controls=0');
    expect(frame?.getAttribute('src')).toContain('mute=1');

    fireEvent.click(screen.getByRole('button', { name: 'Смотреть крупно' }));
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    expect(document.querySelector('iframe')).toBe(frame);
    fireEvent.click(screen.getByRole('button', { name: 'Свернуть' }));
    expect(document.querySelectorAll('iframe')).toHaveLength(1);
    expect(document.querySelector('iframe')).toBe(frame);
  });
});
