import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import BarClient from '../BarClient';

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

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  });
}

function seatedState() {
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
    messages: [],
    piero: { awake: true, thinking: false, limited: false },
    pokes: [],
    tv: null,
    board: [],
    full: false,
  };
}

function installMessagingFetch(
  message: (body: string) => Promise<unknown>
) {
  const messages: string[] = [];
  global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/talks/state') return jsonResponse(seatedState());
    if (url === '/api/talks/heartbeat') return jsonResponse({ ok: true, seatId: 1 });
    if (url === '/api/talks/message') {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as { body?: string };
      const body = String(parsed.body ?? '');
      messages.push(body);
      return message(body);
    }
    return jsonResponse({ ok: true });
  }) as unknown as typeof fetch;
  return messages;
}

beforeEach(() => {
  window.localStorage.clear();
  jest.restoreAllMocks();
});

describe('BarClient message delivery', () => {
  it('shows an optimistic message, locks duplicate submits and confirms the server id', async () => {
    let resolveMessage: ((value: unknown) => void) | null = null;
    const sent = installMessagingFetch(
      () =>
        new Promise((resolve) => {
          resolveMessage = resolve;
        })
    );

    render(<BarClient />);
    const input = await screen.findByLabelText('Реплика');
    fireEvent.change(input, { target: { value: 'привет' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(screen.getByText('привет')).toBeInTheDocument();
    expect(screen.getByText('Отправляется…')).toBeInTheDocument();
    expect(input).toHaveValue('');

    fireEvent.change(input, { target: { value: 'второе' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(sent).toEqual(['привет']);
    expect(input).toHaveValue('второе');

    resolveMessage?.(
      await jsonResponse({
        ok: true,
        message: {
          id: 'server-1',
          seatId: 1,
          kind: 'guest',
          body: 'привет',
          name: 'Анна',
          createdAt: new Date().toISOString(),
        },
      })
    );

    await waitFor(() => {
      expect(screen.getByText('Отправлено')).toBeInTheDocument();
    });
    expect(screen.getAllByText('привет')).toHaveLength(1);
    expect(input).toHaveValue('второе');
  });

  it('preserves the draft, marks failure and retries the same failed line', async () => {
    let attempt = 0;
    const sent = installMessagingFetch(() => {
      attempt += 1;
      if (attempt === 1) return jsonResponse({ error: 'bar_unavailable' }, 500);
      return jsonResponse({
        ok: true,
        message: {
          id: 'server-2',
          seatId: 1,
          kind: 'guest',
          body: 'не ушло',
          name: 'Анна',
          createdAt: new Date().toISOString(),
        },
      });
    });

    render(<BarClient />);
    const input = await screen.findByLabelText('Реплика');
    fireEvent.change(input, { target: { value: 'не ушло' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сказать' }));

    await waitFor(() => {
      expect(screen.getByText('Не отправлено')).toBeInTheDocument();
    });
    expect(input).toHaveValue('не ушло');

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => {
      expect(screen.getByText('Отправлено')).toBeInTheDocument();
    });
    expect(sent).toEqual(['не ушло', 'не ушло']);
    expect(input).toHaveValue('');
  });
});
