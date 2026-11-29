import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import TelegramEditorialWorkspace from '../TelegramEditorialWorkspace';
import type {
  EditorialDashboardSnapshot,
  EditorialDraft,
} from '@/lib/telegram/ecosystem/editorial/types';

function response(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

const DRAFT: EditorialDraft = {
  id: '11111111-1111-4111-8111-111111111111',
  channelKey: 'main',
  format: 'daily_summary',
  status: 'draft',
  body: 'Пьеро · сводка дня\n\nТекст.\n\n— Пьеро',
  bodyHash: 'hash',
  fingerprint: 'fingerprint',
  sourceKeys: ['main:flow:1'],
  sourceEventIds: [],
  topicKeys: [],
  mode: 'review',
  reason: null,
  approvedBy: null,
  approvedAt: null,
  delayedUntil: null,
  reviewChatId: null,
  reviewMessageId: null,
  validation: {
    ok: true,
    checkedAt: '',
    fingerprint: 'fingerprint',
    bodyHash: 'hash',
    violations: [],
  },
  createdAt: '2026-11-29T09:00:00.000Z',
  updatedAt: '2026-11-29T09:00:00.000Z',
};

function snapshot(overrides: Partial<EditorialDashboardSnapshot> = {}): EditorialDashboardSnapshot {
  return {
    generatedAt: '2026-11-29T10:00:00.000Z',
    storage: 'available',
    settings: { editorialEnabled: true, manualDay: false },
    lastRun: null,
    activeRun: null,
    drafts: [DRAFT],
    journal: [],
    sources: [
      {
        key: 'flow',
        eventCount: 2,
        lastEventAt: '2026-11-29T08:00:00.000Z',
        lastRunFoundEvents: true,
      },
      { key: 'journal', eventCount: 0, lastEventAt: null, lastRunFoundEvents: false },
      {
        key: 'temple',
        eventCount: 1,
        lastEventAt: '2026-11-28T00:00:00.000Z',
        lastRunFoundEvents: true,
      },
    ],
    formats: [
      { format: 'daily_summary', state: 'ready', reason: null, violations: [] },
      {
        format: 'flow_selection',
        state: 'skipped',
        reason: 'fewer_than_two_eligible_items',
        violations: [],
      },
    ],
    ...overrides,
  };
}

const RUN_RESULT = {
  ok: true,
  dryRun: false,
  drafts: [
    {
      id: DRAFT.id,
      format: 'daily_summary',
      status: 'draft',
      sourceKeys: ['main:flow:1'],
    },
  ],
  blocked: [
    {
      format: 'temple_report',
      reason: 'validation_failed',
      violations: [{ code: 'number_not_in_source', message: 'Number is not in the source.' }],
    },
  ],
  skipped: [
    {
      format: 'flow_selection',
      action: 'format_skipped',
      reason: 'fewer_than_two_eligible_items',
      eventKeys: [],
    },
  ],
  delivery: { ownerDrafts: 1, failures: 0 },
  run: {
    id: 'run-1',
    status: 'completed',
    startedAt: '2026-11-29T09:00:00.000Z',
    finishedAt: '2026-11-29T09:01:00.000Z',
    actorTelegramId: 42,
    sources: { flow: true, journal: false, temple: true },
    draftCount: 1,
    blockedCount: 1,
    skippedCount: 1,
    delivered: 1,
    failures: 0,
    error: null,
    mode: 'review',
    publicSend: false,
    published: false,
  },
};

function fetchMock() {
  let currentDraft = DRAFT;

  const mock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();

    if (url === '/api/telegram/ecosystem/editorial' && method === 'POST') {
      return response(RUN_RESULT);
    }

    if (url === '/api/telegram/ecosystem/editorial' && method === 'GET') {
      return response({
        ok: true,
        dryRun: true,
        drafts: [{ ...RUN_RESULT.drafts[0], id: 'preview-id' }],
        blocked: RUN_RESULT.blocked,
        skipped: RUN_RESULT.skipped,
      });
    }

    if (url === '/api/telegram/ecosystem/editorial/status') {
      return response({ ok: true, snapshot: snapshot({ drafts: [currentDraft] }) });
    }

    if (url === '/api/telegram/ecosystem/editorial/settings') {
      return response({ ok: true });
    }

    if (url.endsWith('/test-send')) {
      return response({
        ok: true,
        test: true,
        sent: true,
        publicSend: false,
        published: false,
        delivery: { chatId: 42, parts: 1, delivered: 1, failures: 0 },
      });
    }

    if (url.startsWith('/api/telegram/ecosystem/editorial/drafts/')) {
      currentDraft = { ...DRAFT, body: 'Обновлённый текст.', status: 'draft' };

      return response({
        ok: true,
        draft: currentDraft,
        journal: {
          draftId: DRAFT.id,
          eventIds: [],
          channelKey: 'main',
          action: 'edit_applied',
          status: 'draft',
          actor: 'owner',
          actorTelegramId: 42,
          reason: null,
          bodyHash: 'new',
          metadata: {},
          createdAt: '2026-11-29T11:00:00.000Z',
        },
      });
    }

    return response({ error: 'not_found' }, false, 404);
  });

  global.fetch = mock as unknown as typeof fetch;
  return mock;
}

describe('TelegramEditorialWorkspace', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends the run as POST and shows drafts, delivered count and skip reasons', async () => {
    const fetch = fetchMock();
    render(<TelegramEditorialWorkspace initialSnapshot={snapshot()} lang="ru" />);

    fireEvent.click(screen.getByTestId('editorial-run'));

    const result = await screen.findByTestId('editorial-run-result');
    expect(result).toHaveTextContent('Создано черновиков: 1');
    expect(result).toHaveTextContent('меньше двух подходящих публикаций Flow');
    expect(result).toHaveTextContent('число не подтверждается источником');
    expect(result).toHaveTextContent('доставлено в личный Telegram: 1');

    expect(fetch).toHaveBeenCalledWith(
      '/api/telegram/ecosystem/editorial',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' })
    );
  });

  it('labels preview as GET, read-only and explicitly not a run', async () => {
    const fetch = fetchMock();
    render(<TelegramEditorialWorkspace initialSnapshot={snapshot()} lang="ru" />);

    fireEvent.click(screen.getByTestId('editorial-preview'));

    const result = await screen.findByTestId('editorial-preview-result');
    expect(result).toHaveTextContent('Предпросмотр (GET)');
    expect(result).toHaveTextContent('не сохранено');
    expect(result).toHaveTextContent('Ничего не создано, не отправлено и не опубликовано.');

    const call = fetch.mock.calls.find(
      ([input, init]) =>
        String(input) === '/api/telegram/ecosystem/editorial' &&
        ((init as RequestInit | undefined)?.method ?? 'GET') === 'GET'
    );
    expect(call).toBeTruthy();
    expect(fetch).not.toHaveBeenCalledWith(
      '/api/telegram/ecosystem/editorial',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('persists a setting and shows the saved state', async () => {
    const fetch = fetchMock();
    render(
      <TelegramEditorialWorkspace
        initialSnapshot={snapshot({ settings: { editorialEnabled: false, manualDay: false } })}
        lang="ru"
      />
    );

    const toggle = screen.getByRole('switch', { name: 'Цикл включён' });
    fireEvent.click(toggle);

    await waitFor(() => {
      expect(screen.getByText('Сохранено.')).toBeInTheDocument();
    });

    expect(fetch).toHaveBeenCalledWith(
      '/api/telegram/ecosystem/editorial/settings',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ key: 'editorial_enabled', value: true }),
      })
    );
  });

  it('prevents a double click while the run is pending', async () => {
    let resolveRun: ((value: Response) => void) | undefined;
    const fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url === '/api/telegram/ecosystem/editorial' && init?.method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveRun = resolve;
        });
      }

      if (url === '/api/telegram/ecosystem/editorial/status') {
        return response({ ok: true, snapshot: snapshot() });
      }

      return response({ error: 'not_found' }, false, 404);
    });
    global.fetch = fetch as unknown as typeof fetch;

    render(<TelegramEditorialWorkspace initialSnapshot={snapshot()} lang="ru" />);

    const run = screen.getByTestId('editorial-run');
    fireEvent.click(run);
    fireEvent.click(run);

    const loading = await screen.findByRole('button', { name: 'Собираем…' });
    expect(loading).toBeDisabled();
    expect(
      fetch.mock.calls.filter(
        ([input, init]) =>
          String(input) === '/api/telegram/ecosystem/editorial' &&
          (init as RequestInit | undefined)?.method === 'POST'
      )
    ).toHaveLength(1);

    resolveRun?.(response(RUN_RESULT));
    await screen.findByTestId('editorial-run-result');
  });

  it('shows a clear conflict message for a 409 run response', async () => {
    global.fetch = jest.fn(async () =>
      response({ ok: false, error: 'run_in_progress' }, false, 409)
    ) as unknown as typeof fetch;

    render(<TelegramEditorialWorkspace initialSnapshot={snapshot()} lang="ru" />);

    fireEvent.click(screen.getByTestId('editorial-run'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Запуск уже выполняется');
  });

  it('sends an explicit test to the owner private chat without a draft action', async () => {
    const fetch = fetchMock();
    render(<TelegramEditorialWorkspace initialSnapshot={snapshot()} lang="ru" />);

    fireEvent.click(screen.getByTestId(`editorial-test-send-${DRAFT.id}`));

    await waitFor(() => {
      expect(
        screen.getByText(
          'Тест отправлен в личный чат владельца. Черновик не одобрен и не опубликован.'
        )
      ).toBeInTheDocument();
    });

    expect(fetch).toHaveBeenCalledWith(
      `/api/telegram/ecosystem/editorial/drafts/${DRAFT.id}/test-send`,
      expect.objectContaining({
        method: 'POST',
        credentials: 'same-origin',
        body: JSON.stringify({}),
      })
    );
    expect(fetch).not.toHaveBeenCalledWith(
      `/api/telegram/ecosystem/editorial/drafts/${DRAFT.id}`,
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('edits a draft through the server and records the audit entry', async () => {
    const fetch = fetchMock();
    render(<TelegramEditorialWorkspace initialSnapshot={snapshot()} lang="ru" />);

    expect(screen.getByTestId(`editorial-preview-${DRAFT.id}`)).toHaveTextContent('Текст.');

    fireEvent.click(screen.getByRole('button', { name: 'Изменить' }));

    const textarea = screen.getByLabelText('Новая версия текста');
    fireEvent.change(textarea, { target: { value: 'Обновлённый текст.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить правку' }));

    await waitFor(() => {
      expect(screen.getByText('Действие записано в аудит.')).toBeInTheDocument();
    });

    expect(screen.getByTestId(`editorial-preview-${DRAFT.id}`)).toHaveTextContent(
      'Обновлённый текст.'
    );

    expect(fetch).toHaveBeenCalledWith(
      `/api/telegram/ecosystem/editorial/drafts/${DRAFT.id}`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          action: 'edit',
          expectedBodyHash: 'hash',
          body: 'Обновлённый текст.',
        }),
      })
    );
  });

  it('renders validation violations returned by a blocked draft action', async () => {
    global.fetch = jest.fn(async () =>
      response(
        {
          ok: false,
          error: 'validation_failed',
          violations: [{ code: 'too_long', message: 'Draft is too long.' }],
        },
        false,
        422
      )
    ) as unknown as typeof fetch;

    render(<TelegramEditorialWorkspace initialSnapshot={snapshot()} lang="ru" />);

    fireEvent.click(screen.getByRole('button', { name: 'Одобрить' }));

    await waitFor(() => {
      expect(
        screen.getByText(/Действие не выполнено. текст длиннее допустимого/)
      ).toBeInTheDocument();
    });
  });
});
