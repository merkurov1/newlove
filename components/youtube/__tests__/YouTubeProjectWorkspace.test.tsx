jest.mock('@/lib/auth/adminFetch', () => ({
  adminFetch: (input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init),
  readAdminAuthSnapshot: jest.fn(async () => ({
    hasSession: true,
    email: 'owner@example.com',
    expiresAtMs: Date.now() + 60 * 60 * 1000,
  })),
}));

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import YouTubeProjectWorkspace from '../YouTubeProjectWorkspace';

const PROJECTS = [
  { slug: 'art-engine', name: 'Art Engine', defaultChannelHandle: '@merkurov-art' },
  { slug: 'unframed', name: 'UNFRAMED', defaultChannelHandle: '@unframed-tv' },
  { slug: 'pierrot', name: 'Pierrot', defaultChannelHandle: '@unframed-tv' },
  { slug: 'heart-and-angel', name: 'Heart & Angel', defaultChannelHandle: '@heartandangel' },
] as const;

type FetchCall = [input: RequestInfo | URL, init?: RequestInit];

function response(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => body,
  } as Response;
}

function statusPayload(project: string) {
  return {
    schemaReady: true,
    project,
    projects: PROJECTS,
    connections: [
      {
        id: 'connection-1',
        googleAccountEmail: 'owner@example.com',
        googleAccountName: 'Owner',
        status: 'connected',
        scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    ],
    channels: [
      {
        id: 'channel-record-1',
        connectionId: 'connection-1',
        channelId: 'UC_art',
        title: 'Merkurov Art',
        handle: '@merkurov-art',
        thumbnailUrl: null,
        status: 'active',
        subscriberCount: 10,
        viewCount: 100,
        videoCount: 5,
      },
    ],
    bindings: [],
    activeByProject: {},
    active: null,
    config: {
      connectUrl: `/api/admin/youtube/channels/connect?project=${project}`,
      redirectUri: 'https://example.test/api/auth/youtube-channels/callback',
      scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
      oauthConfigured: true,
      missingEnv: [] as string[],
    },
  };
}

function installFetch(project: string) {
  const fetchMock = jest.fn(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input);

      if (url === `/api/admin/youtube/channels?project=${project}`) {
        return response(statusPayload(project));
      }

      if (url === '/api/admin/youtube/channels' && init?.method === 'POST') {
        return response({ ok: true, action: 'bind' });
      }

      return response({ error: 'not_found' }, false, 404);
    }
  );

  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

const MULTI_CONNECTIONS = [
  {
    id: 'connection-art',
    googleAccountEmail: 'merckurov@gmail.com',
    googleAccountName: 'Merkurov',
    status: 'connected',
    scopes: [
      'https://www.googleapis.com/auth/youtube.readonly',
      'https://www.googleapis.com/auth/youtube.force-ssl',
    ],
    connectedAt: '2026-01-01T00:00:00.000Z',
    lastErrorCode: null,
    lastErrorMessage: null,
    hasRefreshToken: true,
    canEdit: true,
  },
  {
    id: 'connection-unframed',
    googleAccountEmail: 'unframed@example.com',
    googleAccountName: 'UNFRAMED',
    status: 'connected',
    scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
    connectedAt: '2026-01-02T00:00:00.000Z',
    lastErrorCode: null,
    lastErrorMessage: null,
    hasRefreshToken: true,
    canEdit: false,
  },
];

const MULTI_CHANNELS = [
  {
    id: 'channel-art',
    connectionId: 'connection-art',
    channelId: 'UC_art',
    title: 'Merkurov Art',
    handle: '@merkurov-art',
    thumbnailUrl: null,
    status: 'active',
    subscriberCount: 10,
    viewCount: 100,
    videoCount: 5,
  },
  {
    id: 'channel-unframed',
    connectionId: 'connection-unframed',
    channelId: 'UC_unframed',
    title: 'UNFRAMED',
    handle: '@unframed-tv',
    thumbnailUrl: null,
    status: 'active',
    subscriberCount: 20,
    viewCount: 200,
    videoCount: 6,
  },
  {
    id: 'channel-heart',
    connectionId: 'connection-unframed',
    channelId: 'UC_heart',
    title: 'Heart & Angel',
    handle: '@heartandangel',
    thumbnailUrl: null,
    status: 'active',
    subscriberCount: 30,
    viewCount: 300,
    videoCount: 7,
  },
];

const MULTI_ACTIVE: Record<string, { binding: unknown; channel: unknown; connection: unknown }> = {
  'art-engine': {
    binding: {
      id: 'binding-art',
      projectSlug: 'art-engine',
      channelRecordId: 'channel-art',
      channelId: 'UC_art',
      isActive: true,
    },
    channel: MULTI_CHANNELS[0],
    connection: MULTI_CONNECTIONS[0],
  },
  unframed: {
    binding: {
      id: 'binding-unframed',
      projectSlug: 'unframed',
      channelRecordId: 'channel-unframed',
      channelId: 'UC_unframed',
      isActive: true,
    },
    channel: MULTI_CHANNELS[1],
    connection: MULTI_CONNECTIONS[1],
  },
  pierrot: {
    binding: {
      id: 'binding-pierrot',
      projectSlug: 'pierrot',
      channelRecordId: 'channel-unframed',
      channelId: 'UC_unframed',
      isActive: true,
    },
    channel: MULTI_CHANNELS[1],
    connection: MULTI_CONNECTIONS[1],
  },
};

function multiProjectPayload(project: string) {
  const activeByProject = Object.fromEntries(
    Object.entries(MULTI_ACTIVE).filter(([slug]) => slug !== project)
  );

  return {
    schemaReady: true,
    project,
    projects: PROJECTS,
    connections: MULTI_CONNECTIONS,
    channels: MULTI_CHANNELS,
    bindings: Object.values(MULTI_ACTIVE).map((item) => item.binding),
    activeByProject,
    active: MULTI_ACTIVE[project] ?? null,
    config: {
      connectUrl: `/api/admin/youtube/channels/connect?project=${project}`,
      redirectUri: 'https://example.test/api/auth/youtube-management/callback',
      scopes: [
        'https://www.googleapis.com/auth/youtube.readonly',
        'https://www.googleapis.com/auth/youtube.force-ssl',
      ],
      editScope: 'https://www.googleapis.com/auth/youtube.force-ssl',
      oauthConfigured: true,
      missingEnv: [],
    },
  };
}

function installMultiProjectFetch() {
  const fetchMock = jest.fn(
    async (input: RequestInfo | URL): Promise<Response> => {
      const url = new URL(String(input), 'https://example.test');

      if (url.pathname === '/api/admin/youtube/channels') {
        return response(multiProjectPayload(url.searchParams.get('project') || 'art-engine'));
      }

      if (url.pathname.endsWith('/analytics')) {
        return response({ report: { bound: false, reason: 'unbound in test' } });
      }

      if (url.pathname.endsWith('/videos')) {
        return response({
          page: {
            channel: { id: 'UC_test', title: null, handle: null },
            items: [],
            nextPageToken: null,
            pageToken: null,
            totalResults: 0,
          },
        });
      }

      return response({ error: 'not_found' }, false, 404);
    }
  );

  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

describe('YouTube project workspace state refresh', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows a visible loading state, disables duplicate clicks and confirms success', async () => {
    let resolveRefresh: ((value: Response) => void) | undefined;
    let statusCalls = 0;

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/admin/youtube/channels?project=art-engine') {
        statusCalls += 1;
        if (statusCalls === 1) return response(statusPayload('art-engine'));
        return new Promise<Response>((resolve) => {
          resolveRefresh = resolve;
        });
      }
      return response({ error: 'not_found' }, false, 404);
    }) as unknown as typeof fetch;

    render(<YouTubeProjectWorkspace project="art-engine" />);

    const refresh = await screen.findByRole('button', { name: 'Обновить состояние' });
    fireEvent.click(refresh);

    const loading = await screen.findByRole('button', { name: 'Обновление…' });
    expect(loading).toBeDisabled();
    expect(screen.getByText('Читаю состояние YouTube…')).toBeInTheDocument();

    resolveRefresh?.(response(statusPayload('art-engine')));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Обновить состояние' })).toBeEnabled();
    });
    expect(screen.getByText(/Состояние обновлено:/)).toBeInTheDocument();
  });

  it('surfaces the HTTP status and safe error code when the state fetch fails, with retry', async () => {
    let statusCalls = 0;

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/admin/youtube/channels?project=art-engine') {
        statusCalls += 1;
        if (statusCalls === 1) return response(statusPayload('art-engine'));
        return response(
          {
            error: 'state_read_failed',
            code: '42501',
            message: 'Не удалось прочитать состояние YouTube из базы.',
            retryable: true,
          },
          false,
          500
        );
      }
      return response({ error: 'not_found' }, false, 404);
    }) as unknown as typeof fetch;

    render(<YouTubeProjectWorkspace project="art-engine" />);

    const refresh = await screen.findByRole('button', { name: 'Обновить состояние' });
    fireEvent.click(refresh);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Не удалось прочитать состояние YouTube из базы.');
    expect(alert).toHaveTextContent('HTTP 500');
    expect(alert).toHaveTextContent('код: state_read_failed');
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeEnabled();
  });

  it('keeps connect actionable when the initial state fetch fails', async () => {
    global.fetch = jest.fn(async () =>
      response({ error: 'Unauthorized' }, false, 401)
    ) as unknown as typeof fetch;

    render(<YouTubeProjectWorkspace project="art-engine" />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('HTTP 401');
    expect(alert).toHaveTextContent('код: Unauthorized');
    expect(alert).toHaveTextContent('Сервер не подтвердил сессию администратора');
    expect(screen.getByRole('link', { name: 'Войти заново' })).toHaveAttribute(
      'href',
      '/login?next=%2Fadmin%2Fpierrot%2Fyoutube'
    );
    expect(screen.getByRole('button', { name: 'Подключить Google-аккаунт' })).toBeEnabled();
  });
});

describe('YouTube workspace multi-account states', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('shows both Google accounts, the reconnect hint only for the failing one, and disconnects only that account', async () => {
    const payload = {
      ...statusPayload('art-engine'),
      connections: [
        {
          id: 'connection-a',
          googleAccountEmail: 'merckurov@gmail.com',
          googleAccountName: 'Merkurov',
          status: 'connected',
          scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
          connectedAt: '2026-01-01T00:00:00.000Z',
          lastErrorCode: null,
          lastErrorMessage: null,
          hasRefreshToken: true,
        },
        {
          id: 'connection-b',
          googleAccountEmail: 'unframed@example.com',
          googleAccountName: 'UNFRAMED',
          status: 'needs_reauthorization',
          scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
          connectedAt: '2026-01-02T00:00:00.000Z',
          lastErrorCode: 'refresh_rejected',
          lastErrorMessage: 'Google no longer accepts this authorization.',
          hasRefreshToken: true,
        },
      ],
      channels: [
        {
          id: 'channel-a',
          connectionId: 'connection-a',
          channelId: 'UC_art',
          title: 'Merkurov Art',
          handle: '@merkurov-art',
          thumbnailUrl: null,
          status: 'active',
          subscriberCount: 10,
          viewCount: 100,
          videoCount: 5,
        },
        {
          id: 'channel-b1',
          connectionId: 'connection-b',
          channelId: 'UC_unframed',
          title: 'UNFRAMED',
          handle: '@unframed-tv',
          thumbnailUrl: null,
          status: 'active',
          subscriberCount: 20,
          viewCount: 200,
          videoCount: 6,
        },
        {
          id: 'channel-b2',
          connectionId: 'connection-b',
          channelId: 'UC_heart',
          title: 'Heart & Angel',
          handle: '@heartandangel',
          thumbnailUrl: null,
          status: 'active',
          subscriberCount: 30,
          viewCount: 300,
          videoCount: 7,
        },
      ],
    };

    const fetchMock = jest.fn(
      async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = String(input);
        if (url === '/api/admin/youtube/channels?project=art-engine') {
          return response(payload);
        }
        if (url === '/api/admin/youtube/channels' && init?.method === 'POST') {
          return response({ ok: true, action: 'disconnect', revoked: true });
        }
        return response({ error: 'not_found' }, false, 404);
      }
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<YouTubeProjectWorkspace project="art-engine" />);

    expect(await screen.findByRole('option', { name: 'merckurov@gmail.com' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'unframed@example.com' })).toBeInTheDocument();
    expect(screen.getByText('Google no longer accepts this authorization.')).toBeInTheDocument();

    const reconnectButtons = screen.getAllByRole('button', {
      name: 'Переподключить этот аккаунт',
    });
    expect(reconnectButtons).toHaveLength(1);

    fireEvent.click(reconnectButtons[0]);

    await waitFor(() => {
      const calls = fetchMock.mock.calls as unknown as FetchCall[];
      const connectCall = calls.find(([url]) =>
        String(url).startsWith('/api/admin/youtube/channels/connect')
      );
      expect(connectCall).toBeDefined();
      const connectUrl = String(connectCall?.[0]);
      expect(connectUrl).toContain('format=json');
      expect(connectUrl).toContain('login_hint=unframed%40example.com');
      expect(connectUrl).toContain('select_account=true');
    });

    const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);
    const disconnectButtons = screen.getAllByRole('button', { name: 'Отозвать доступ' });
    fireEvent.click(disconnectButtons[1]);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/youtube/channels',
        expect.objectContaining({ method: 'POST' })
      );
    });
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('unframed@example.com'));

    const calls = fetchMock.mock.calls as unknown as FetchCall[];
    const disconnectCall = calls.find(
      ([url, init]) => String(url) === '/api/admin/youtube/channels' && init?.method === 'POST'
    );
    expect(JSON.parse(String(disconnectCall?.[1]?.body))).toMatchObject({
      action: 'disconnect',
      connectionId: 'connection-b',
    });
  });

  it('requires an explicit confirmation before revoking an account grant', async () => {
    const fetchMock = installFetch('art-engine');
    const confirmSpy = jest
      .spyOn(window, 'confirm')
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    const disconnectCalls = () =>
      (fetchMock.mock.calls as unknown as FetchCall[]).filter(
        ([url, init]) => String(url) === '/api/admin/youtube/channels' && init?.method === 'POST'
      );

    render(<YouTubeProjectWorkspace project="art-engine" />);

    const disconnect = await screen.findByRole('button', { name: 'Отозвать доступ' });
    fireEvent.click(disconnect);

    await waitFor(() => expect(confirmSpy).toHaveBeenCalledTimes(1));
    expect(disconnectCalls()).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Отозвать доступ' }));

    await waitFor(() => expect(disconnectCalls()).toHaveLength(1));
    expect(JSON.parse(String(disconnectCalls()[0]?.[1]?.body))).toMatchObject({
      action: 'disconnect',
      connectionId: 'connection-1',
    });
  });

  it('offers reconnect when a connected row has no stored refresh token', async () => {
    const payload = statusPayload('art-engine');
    payload.connections = [
      {
        ...payload.connections[0],
        status: 'connected',
        lastErrorCode: null,
        hasRefreshToken: false,
      },
    ];
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/admin/youtube/channels?project=art-engine') {
        return response(payload);
      }
      return response({ error: 'not_found' }, false, 404);
    }) as unknown as typeof fetch;

    render(<YouTubeProjectWorkspace project="art-engine" />);

    expect(
      await screen.findByRole('button', { name: 'Переподключить этот аккаунт' })
    ).toBeEnabled();
    expect(screen.getByText(/нет refresh token/)).toBeInTheDocument();
  });
});

describe('YouTube project switching uses the project binding', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('selects the active connection and channel for each project and clears an unbound project', async () => {
    installMultiProjectFetch();

    const { rerender } = render(<YouTubeProjectWorkspace project="art-engine" />);

    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-art');
    });
    expect(screen.getByLabelText('Канал')).toHaveValue('channel-art');
    expect(screen.getAllByText('merckurov@gmail.com').length).toBeGreaterThan(0);

    rerender(<YouTubeProjectWorkspace project="unframed" />);

    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-unframed');
    });
    expect(screen.getByLabelText('Канал')).toHaveValue('channel-unframed');
    expect(screen.getAllByText('unframed@example.com').length).toBeGreaterThan(0);

    // Pierrot deliberately shares the same channel but keeps its own binding.
    rerender(<YouTubeProjectWorkspace project="pierrot" />);

    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-unframed');
    });
    expect(screen.getByLabelText('Канал')).toHaveValue('channel-unframed');
    expect(screen.getByRole('heading', { name: 'YouTube · Pierrot' })).toBeInTheDocument();

    rerender(<YouTubeProjectWorkspace project="heart-and-angel" />);

    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('');
    });
    expect(screen.getByLabelText('Канал')).toHaveValue('');
    expect(screen.getByText('Проект не привязан к каналу')).toBeInTheDocument();
    expect(screen.getByText(/У проекта/)).toHaveTextContent('Heart & Angel');

    // Switching back must restore the first project's own binding, not the
    // previously viewed project's selection.
    rerender(<YouTubeProjectWorkspace project="art-engine" />);

    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-art');
    });
    expect(screen.getByLabelText('Канал')).toHaveValue('channel-art');
  });

  it('filters the channel list by the selected Google account and never keeps a stale channel', async () => {
    const fetchMock = installMultiProjectFetch();

    render(<YouTubeProjectWorkspace project="art-engine" />);

    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-art');
    });

    const channelSelect = screen.getByLabelText('Канал');
    const optionValues = () =>
      within(channelSelect)
        .getAllByRole('option')
        .map((option) => option.getAttribute('value'));

    // Only channels that belong to the project's active connection are offered.
    expect(optionValues()).toEqual(['', 'channel-art']);

    fireEvent.change(screen.getByLabelText('Google-аккаунт'), {
      target: { value: 'connection-unframed' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-unframed');
    });

    // One Google account may own several channels; the other account's channel
    // must disappear from the list.
    expect(optionValues()).toEqual(['', 'channel-unframed', 'channel-heart']);
    // Switching accounts never preselects the first channel of that account:
    // the owner must choose explicitly before a bind becomes possible.
    expect(screen.getByLabelText('Канал')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Привязать канал к проекту' })).toBeDisabled();

    fireEvent.change(channelSelect, { target: { value: 'channel-heart' } });
    expect(channelSelect).toHaveValue('channel-heart');

    // Switching back restores the project's active binding, not the channel
    // that was being inspected while the other account was selected.
    fireEvent.change(screen.getByLabelText('Google-аккаунт'), {
      target: { value: 'connection-art' },
    });

    await waitFor(() => {
      expect(screen.getByLabelText('Канал')).toHaveValue('channel-art');
    });
    expect(optionValues()).toEqual(['', 'channel-art']);

    const calls = fetchMock.mock.calls as unknown as FetchCall[];
    expect(
      calls.some(([url]) => String(url) === '/api/admin/youtube/channels?project=art-engine')
    ).toBe(true);
  });

  it('does not repaint the new project when a bind from the previous project resolves late', async () => {
    let resolveBind: ((value: Response) => void) | undefined;

    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'https://example.test');

      if (url.pathname === '/api/admin/youtube/channels' && init?.method === 'POST') {
        return new Promise<Response>((resolve) => {
          resolveBind = resolve;
        });
      }

      if (url.pathname === '/api/admin/youtube/channels') {
        return response(multiProjectPayload(url.searchParams.get('project') || 'art-engine'));
      }

      if (url.pathname.endsWith('/analytics')) {
        return response({ report: { bound: false, reason: 'unbound in test' } });
      }

      if (url.pathname.endsWith('/videos')) {
        return response({
          page: {
            channel: { id: 'UC_test', title: null, handle: null },
            items: [],
            nextPageToken: null,
            pageToken: null,
            totalResults: 0,
          },
        });
      }

      return response({ error: 'not_found' }, false, 404);
    }) as unknown as typeof fetch;

    const { rerender } = render(<YouTubeProjectWorkspace project="art-engine" />);

    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-art');
    });
    expect(screen.getByLabelText('Канал')).toHaveValue('channel-art');

    fireEvent.click(screen.getByRole('button', { name: 'Привязать канал к проекту' }));
    await waitFor(() => expect(resolveBind).toBeDefined());

    // The owner switches tab before the bind request finishes.
    rerender(<YouTubeProjectWorkspace project="unframed" />);
    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-unframed');
    });

    resolveBind?.(response({ ok: true, action: 'bind' }));

    // The late response belongs to art-engine and must not touch UNFRAMED.
    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-unframed');
    });
    expect(screen.getByLabelText('Канал')).toHaveValue('channel-unframed');
    expect(screen.queryByText('Канал привязан к проекту.')).not.toBeInTheDocument();
  });

  it('does not offer a bind action when an account has no discovered channels yet', async () => {
    const payload = statusPayload('art-engine');
    payload.connections = [
      {
        id: 'connection-empty',
        googleAccountEmail: 'empty@example.com',
        googleAccountName: 'Empty',
        status: 'connected',
        scopes: ['https://www.googleapis.com/auth/youtube.readonly'],
        connectedAt: '2026-01-01T00:00:00.000Z',
        lastErrorCode: null,
        lastErrorMessage: null,
        hasRefreshToken: true,
      },
    ];
    payload.channels = [];

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'https://example.test');
      if (url.pathname === '/api/admin/youtube/channels') {
        return response(payload);
      }
      return response({ error: 'not_found' }, false, 404);
    }) as unknown as typeof fetch;

    render(<YouTubeProjectWorkspace project="art-engine" />);

    expect(await screen.findByText('empty@example.com')).toBeInTheDocument();
    expect(
      screen.getByText(/Google пока не вернул каналы для подключённых аккаунтов/)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Привязать канал к проекту' })
    ).not.toBeInTheDocument();
    // The connection is healthy; refresh is the explicit recovery action.
    expect(screen.getByRole('button', { name: 'Обновить каналы' })).toBeEnabled();
  });

  it('attaches a refresh failure to the affected Google connection only', async () => {
    const baseFetch = installMultiProjectFetch();
    const fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input), 'https://example.test');

      if (url.pathname === '/api/admin/youtube/channels' && init?.method === 'POST') {
        return response(
          {
            error: 'needs_reauthorization',
            message: 'Google больше не принимает этот grant.',
          },
          false,
          409
        );
      }

      return baseFetch(input, init);
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<YouTubeProjectWorkspace project="art-engine" />);

    const refreshButtons = await screen.findAllByRole('button', { name: 'Обновить каналы' });
    expect(refreshButtons).toHaveLength(2);
    fireEvent.click(refreshButtons[1]);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Google больше не принимает этот grant.');

    const row = screen
      .getAllByText('unframed@example.com')
      .map((element) => element.closest('li'))
      .find((element): element is HTMLLIElement => Boolean(element));

    expect(row).toBeDefined();
    expect(within(row as HTMLElement).getByRole('alert')).toHaveTextContent(
      'Google больше не принимает этот grant.'
    );

    const calls = fetchMock.mock.calls as unknown as FetchCall[];
    const refreshCall = calls.find(
      ([url, init]) => String(url) === '/api/admin/youtube/channels' && init?.method === 'POST'
    );
    expect(JSON.parse(String(refreshCall?.[1]?.body))).toMatchObject({
      action: 'refresh',
      connectionId: 'connection-unframed',
    });
  });

  it('reloads analytics and catalog after an in-place rebind to another channel', async () => {
    let statusVersion = 0;
    const analyticsCalls: string[] = [];
    const catalogCalls: string[] = [];

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'https://example.test');

      if (url.pathname === '/api/admin/youtube/channels') {
        const payload = multiProjectPayload('art-engine');

        if (statusVersion === 1) {
          // A rebind updates the existing active binding row in place; the
          // binding id stays the same while the channel changes.
          payload.active = {
            binding: { ...(MULTI_ACTIVE['art-engine'].binding as Record<string, unknown>) },
            channel: MULTI_CHANNELS[2],
            connection: MULTI_CONNECTIONS[1],
          };
        }

        return response(payload);
      }

      if (url.pathname.endsWith('/analytics')) {
        analyticsCalls.push(url.search);
        return response({ report: { bound: false, reason: 'unbound in test' } });
      }

      if (url.pathname.endsWith('/videos')) {
        catalogCalls.push(url.search);
        return response({
          page: {
            channel: { id: 'UC_test', title: null, handle: null },
            items: [],
            nextPageToken: null,
            pageToken: null,
            totalResults: 0,
          },
        });
      }

      return response({ error: 'not_found' }, false, 404);
    }) as unknown as typeof fetch;

    render(<YouTubeProjectWorkspace project="art-engine" />);

    await waitFor(() => expect(analyticsCalls).toHaveLength(1));
    await waitFor(() => expect(catalogCalls).toHaveLength(1));
    expect(screen.getByLabelText('Канал')).toHaveValue('channel-art');

    statusVersion = 1;
    fireEvent.click(screen.getByRole('button', { name: 'Обновить состояние' }));

    await waitFor(() => expect(analyticsCalls).toHaveLength(2));
    await waitFor(() => expect(catalogCalls).toHaveLength(2));
    await waitFor(() => {
      expect(screen.getByLabelText('Канал')).toHaveValue('channel-heart');
    });
  });

  it('ignores an analytics response that belongs to the project viewed earlier', async () => {
    let resolveArtAnalytics: ((value: Response) => void) | undefined;

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'https://example.test');

      if (url.pathname === '/api/admin/youtube/channels') {
        return response(multiProjectPayload(url.searchParams.get('project') || 'art-engine'));
      }

      if (url.pathname.endsWith('/analytics')) {
        const project = url.searchParams.get('project');

        if (project === 'art-engine') {
          return new Promise<Response>((resolve) => {
            resolveArtAnalytics = resolve;
          });
        }

        return response({ report: { bound: false, reason: 'fresh project report' } });
      }

      if (url.pathname.endsWith('/videos')) {
        return response({
          page: {
            channel: { id: 'UC_test', title: null, handle: null },
            items: [],
            nextPageToken: null,
            pageToken: null,
            totalResults: 0,
          },
        });
      }

      return response({ error: 'not_found' }, false, 404);
    }) as unknown as typeof fetch;

    const { rerender } = render(<YouTubeProjectWorkspace project="art-engine" />);
    await waitFor(() => expect(resolveArtAnalytics).toBeDefined());

    rerender(<YouTubeProjectWorkspace project="unframed" />);
    expect(await screen.findByText('fresh project report')).toBeInTheDocument();

    resolveArtAnalytics?.(response({ report: { bound: false, reason: 'stale project report' } }));

    await waitFor(() => {
      expect(screen.queryByText('stale project report')).not.toBeInTheDocument();
    });
    expect(screen.getByText('fresh project report')).toBeInTheDocument();
  });

  it('does not apply a stale status response after a fast project switch', async () => {
    const pending: Array<{
      project: string;
      resolve: (value: Response) => void;
    }> = [];

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'https://example.test');

      if (url.pathname === '/api/admin/youtube/channels') {
        const project = url.searchParams.get('project') || 'art-engine';
        return new Promise<Response>((resolve) => {
          pending.push({ project, resolve });
        });
      }

      if (url.pathname.endsWith('/analytics')) {
        return response({ report: { bound: false, reason: 'unbound in test' } });
      }

      if (url.pathname.endsWith('/videos')) {
        return response({
          page: {
            channel: { id: 'UC_test', title: null, handle: null },
            items: [],
            nextPageToken: null,
            pageToken: null,
            totalResults: 0,
          },
        });
      }

      return response({ error: 'not_found' }, false, 404);
    }) as unknown as typeof fetch;

    const { rerender } = render(<YouTubeProjectWorkspace project="art-engine" />);
    await waitFor(() => expect(pending.some((item) => item.project === 'art-engine')).toBe(true));

    rerender(<YouTubeProjectWorkspace project="unframed" />);
    await waitFor(() => expect(pending.some((item) => item.project === 'unframed')).toBe(true));

    // Resolve the newer project first, then the stale one. The stale response
    // must not overwrite the selection for the currently visible project.
    pending
      .find((item) => item.project === 'unframed')
      ?.resolve(response(multiProjectPayload('unframed')));
    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-unframed');
    });

    pending
      .find((item) => item.project === 'art-engine')
      ?.resolve(response(multiProjectPayload('art-engine')));

    await waitFor(() => {
      expect(screen.getByLabelText('Google-аккаунт')).toHaveValue('connection-unframed');
    });
  });

  it('shows the exact missing OAuth env names and disables connect', async () => {
    const payload = statusPayload('art-engine');
    payload.config.oauthConfigured = false;
    payload.config.missingEnv = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'];

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/admin/youtube/channels?project=art-engine') {
        return response(payload);
      }
      return response({ error: 'not_found' }, false, 404);
    }) as unknown as typeof fetch;

    render(<YouTubeProjectWorkspace project="art-engine" />);

    expect(
      await screen.findByText(/GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET/)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Подключить Google-аккаунт' })).toBeDisabled();
  });
});

describe.each(PROJECTS)('YouTube project workspace · $slug', ({ slug }) => {
  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = installFetch(slug) as unknown as jest.Mock;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('keeps connect, discovery and bind workflow', async () => {
    render(<YouTubeProjectWorkspace project={slug} />);

    expect(await screen.findByRole('button', { name: 'Подключить Google-аккаунт' })).toBeEnabled();

    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/youtube/channels?project=${slug}`,
      expect.objectContaining({ cache: 'no-store' })
    );

    // Discovery result: the signed-in account is visible, but its channels are
    // not shown until the owner explicitly selects that account.
    expect(await screen.findByRole('option', { name: 'owner@example.com' })).toBeInTheDocument();

    const bind = await screen.findByRole('button', { name: 'Привязать канал к проекту' });
    // An unbound project must not preselect a global connection/channel: the
    // owner explicitly chooses what to bind.
    expect(bind).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Google-аккаунт'), {
      target: { value: 'connection-1' },
    });

    expect(await screen.findByRole('option', { name: /Merkurov Art/ })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Канал'), {
      target: { value: 'channel-record-1' },
    });

    expect(bind).toBeEnabled();
    fireEvent.click(bind);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/admin/youtube/channels',
        expect.objectContaining({ method: 'POST' })
      );
    });

    const calls = fetchMock.mock.calls as unknown as FetchCall[];
    const bindCall = calls.find(
      ([url, init]) => String(url) === '/api/admin/youtube/channels' && init?.method === 'POST'
    );

    expect(JSON.parse(String(bindCall?.[1]?.body))).toMatchObject({
      action: 'bind',
      project: slug,
      channelRecordId: 'channel-record-1',
    });
  });
});
