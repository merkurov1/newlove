import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { BarRealtimeMessage } from '@/lib/bar/realtime';
import type { BarRealtimeStatus } from '../useBarRealtime';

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

let mockRealtimeStatus: BarRealtimeStatus = 'unavailable';
const mockUseBarRealtime = jest.fn(
  (
    _enabled: boolean,
    _onMessage: (message: BarRealtimeMessage) => void,
    _onResync: () => void
  ) => mockRealtimeStatus
);

jest.mock('../useBarRealtime', () => ({
  useBarRealtime: (
    enabled: boolean,
    onMessage: (message: BarRealtimeMessage) => void,
    onResync: () => void
  ) => mockUseBarRealtime(enabled, onMessage, onResync),
}));

import BarClient from '../BarClient';

jest.setTimeout(20_000);

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  });
}

function seatedState(messages: unknown[] = []) {
  return {
    me: {
      id: 'user-1',
      name: 'Анна',
      seatId: 1,
      isAdmin: false,
      banned: false,
    },
    seats: [
      { id: 1, occupied: true, name: 'Анна', initials: 'А', mine: true },
      { id: 2, occupied: false, name: null, initials: null, mine: false },
    ],
    messages,
    piero: { awake: true, thinking: false, limited: false },
    pokes: [],
    tv: null,
    board: [],
    full: false,
  };
}

type RealtimeCallbacks = {
  onMessage?: (message: BarRealtimeMessage) => void;
  onResync?: () => void;
};

function installFetch(options: {
  failState?: () => boolean;
  messageMode?: () => 'ok' | 'fail' | 'hang';
  stateMessages?: () => unknown[];
}) {
  const messageRequests: Array<{ body: string; clientId?: string }> = [];
  let stateCalls = 0;
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/talks/state') {
      stateCalls += 1;
      if (options.failState?.()) return jsonResponse({ error: 'bar_unavailable' }, 500);
      return jsonResponse(seatedState(options.stateMessages?.() ?? []));
    }
    if (url === '/api/talks/heartbeat') return jsonResponse({ ok: true, seatId: 1 });
    if (url === '/api/talks/message') {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as {
        body?: string;
        clientId?: string;
      };
      messageRequests.push({ body: String(parsed.body ?? ''), clientId: parsed.clientId });
      const mode = options.messageMode?.() ?? 'ok';
      if (mode === 'fail') return jsonResponse({ error: 'bar_unavailable' }, 500);
      if (mode === 'hang') {
        return new Promise((_, reject) => {
          const signal = init?.signal;
          const abort = () => reject(new DOMException('Aborted', 'AbortError'));
          if (signal?.aborted) abort();
          else signal?.addEventListener('abort', abort, { once: true });
        });
      }
      return jsonResponse({
        ok: true,
        message: {
          id: parsed.clientId ?? 'server-1',
          seatId: 1,
          kind: 'guest',
          body: parsed.body,
          name: 'Анна',
          createdAt: new Date().toISOString(),
        },
      });
    }
    return jsonResponse({ ok: true });
  }) as unknown as typeof fetch;
  return { messageRequests, getStateCalls: () => stateCalls };
}

beforeEach(() => {
  window.localStorage.clear();
  mockRealtimeStatus = 'unavailable';
  mockUseBarRealtime.mockClear();
  jest.restoreAllMocks();
});

describe('BarClient HTTP connectivity and delivery recovery', () => {
  it('keeps HTTP connected when Realtime fails and tolerates one failed poll before reconnecting', async () => {
    mockRealtimeStatus = 'reconnecting';
    let fail = false;
    const fetchState = installFetch({ failState: () => fail });
    render(<BarClient />);

    await waitFor(() => expect(screen.getByText('На связи')).toBeInTheDocument());
    expect(screen.queryByText('Переподключаемся…')).not.toBeInTheDocument();

    const before = fetchState.getStateCalls();
    fail = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(fetchState.getStateCalls()).toBe(before + 1));
    expect(screen.getByText('На связи')).toBeInTheDocument();

    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(screen.getByText('Переподключаемся…')).toBeInTheDocument());

    fail = false;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(screen.getByText('На связи')).toBeInTheDocument());
  });

  it('resyncs immediately when the tab returns from the background', async () => {
    const fetchState = installFetch({});
    let visibility: DocumentVisibilityState = 'visible';
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    });
    try {
      render(<BarClient />);
      await waitFor(() => expect(screen.getByText('На связи')).toBeInTheDocument());
      const before = fetchState.getStateCalls();

      visibility = 'hidden';
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      visibility = 'visible';
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await waitFor(() => expect(fetchState.getStateCalls()).toBe(before + 1));
    } finally {
      Reflect.deleteProperty(document, 'visibilityState');
    }
  });

  it('retries a failed line with the same idempotency key', async () => {
    let mode: 'ok' | 'fail' = 'fail';
    const fetchState = installFetch({ messageMode: () => mode });
    render(<BarClient />);
    const input = await screen.findByLabelText('Реплика');

    fireEvent.change(input, { target: { value: 'привет' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сказать' }));
    await waitFor(() => expect(screen.getByText('Не отправлено')).toBeInTheDocument());
    expect(input).toHaveValue('привет');
    expect(fetchState.messageRequests).toHaveLength(1);
    const clientId = fetchState.messageRequests[0].clientId;
    expect(clientId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );

    mode = 'ok';
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(screen.getByText('Отправлено')).toBeInTheDocument());
    expect(fetchState.messageRequests[1].clientId).toBe(clientId);
    expect(input).toHaveValue('');
    expect(screen.getAllByText('привет')).toHaveLength(1);
  });

  it('reconciles a lost HTTP response with the broadcast copy without duplicate lines', async () => {
    let callbacks: RealtimeCallbacks = {};
    mockUseBarRealtime.mockImplementation((enabled, onMessage, onResync) => {
      if (enabled) callbacks = { onMessage, onResync };
      return mockRealtimeStatus;
    });
    const serverMessages: unknown[] = [];
    const fetchState = installFetch({
      messageMode: () => 'fail',
      stateMessages: () => serverMessages,
    });
    render(<BarClient />);
    const input = await screen.findByLabelText('Реплика');
    await waitFor(() => expect(callbacks.onMessage).toBeDefined());

    fireEvent.change(input, { target: { value: 'дошло' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сказать' }));
    await waitFor(() => expect(screen.getByText('Не отправлено')).toBeInTheDocument());
    const clientId = fetchState.messageRequests[0].clientId as string;
    const confirmed: BarRealtimeMessage = {
      id: clientId,
      seatId: 1,
      kind: 'guest',
      body: 'дошло',
      name: 'Анна',
      createdAt: new Date().toISOString(),
    };

    act(() => callbacks.onMessage?.(confirmed));
    await waitFor(() => expect(screen.getByText('Отправлено')).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    expect(screen.getAllByText('дошло')).toHaveLength(1);
    expect(input).toHaveValue('');

    // The same message arriving again through HTTP polling stays deduplicated.
    serverMessages.push(confirmed);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(fetchState.getStateCalls()).toBeGreaterThan(1));
    expect(screen.getAllByText('дошло')).toHaveLength(1);
  });

  it('marks a timed-out send failed and recovers confirmation when the saved message arrives', async () => {
    jest.useFakeTimers();
    try {
      let callbacks: RealtimeCallbacks = {};
      mockUseBarRealtime.mockImplementation((enabled, onMessage, onResync) => {
        if (enabled) callbacks = { onMessage, onResync };
        return mockRealtimeStatus;
      });
      const fetchState = installFetch({ messageMode: () => 'hang' });
      render(<BarClient />);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(0);
      });
      const input = screen.getByLabelText('Реплика');
      fireEvent.change(input, { target: { value: 'таймаут' } });
      fireEvent.click(screen.getByRole('button', { name: 'Сказать' }));
      const clientId = fetchState.messageRequests[0].clientId as string;

      await act(async () => {
        await jest.advanceTimersByTimeAsync(15_000);
      });
      expect(screen.getByText('Не отправлено')).toBeInTheDocument();

      act(() =>
        callbacks.onMessage?.({
          id: clientId,
          seatId: 1,
          kind: 'guest',
          body: 'таймаут',
          name: 'Анна',
          createdAt: new Date().toISOString(),
        })
      );
      expect(screen.getByText('Отправлено')).toBeInTheDocument();
      expect(screen.getAllByText('таймаут')).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
