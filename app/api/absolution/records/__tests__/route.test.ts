/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const COMPLETION_KEY = 'completion-key-1234567890';
const RECORD_ID = '22222222-2222-4222-8222-222222222222';

const mockResolveIdentity = jest.fn();
const mockCheckRateLimit = jest.fn();
const mockUpsert = jest.fn();
const mockSelect = jest.fn();
const mockEq = jest.fn();

type QueryResult = { data: unknown; error: unknown };

let capturedRow: Record<string, unknown> | null = null;
let maybeResults: QueryResult[] = [];
let listResult: QueryResult = { data: [], error: null };
let tableCalls: string[] = [];

function makeQuery(table: string) {
  tableCalls.push(table);

  const query: Record<string, unknown> = {
    upsert: (row: Record<string, unknown>, options: unknown) => {
      capturedRow = row;
      mockUpsert(row, options);
      return query;
    },
    select: (...args: unknown[]) => {
      mockSelect(...args);
      return query;
    },
    eq: (...args: unknown[]) => {
      mockEq(...args);
      return query;
    },
    order: () => query,
    limit: () => query,
    maybeSingle: async () => {
      if (maybeResults.length > 0) {
        return maybeResults.shift();
      }

      if (capturedRow) {
        return {
          data: {
            id: RECORD_ID,
            issued_at: '2026-11-30T10:00:00.000Z',
            ...capturedRow,
          },
          error: null,
        };
      }

      return { data: null, error: null };
    },
  };

  query.then = (resolve: (value: QueryResult) => unknown) =>
    Promise.resolve(listResult).then(resolve);

  return query;
}

const mockSupabase = {
  from: (table: string) => makeQuery(table),
};

jest.mock('@/lib/serverAuth', () => ({
  getServerSupabaseClient: () => mockSupabase,
}));

jest.mock('@/lib/temple/identity', () => ({
  resolveTempleIdentity: (...args: unknown[]) => mockResolveIdentity(...args),
}));

jest.mock('@/lib/rateLimit', () => ({
  checkRateLimit: (...args: unknown[]) => mockCheckRateLimit(...args),
  getClientIp: () => '203.0.113.10',
}));

const { POST, GET } = require('../route') as {
  POST: (request: Request) => Promise<Response>;
  GET: (request: Request) => Promise<Response>;
};

function recordRow(overrides: Record<string, unknown> = {}) {
  return {
    id: RECORD_ID,
    completion_key: COMPLETION_KEY,
    ticket_number: 'A1B2C3D4E5',
    burden_key: 'envy',
    display_name: 'Alice',
    schema_version: 1,
    issued_at: '2026-11-30T10:00:00.000Z',
    identity_source: 'supabase',
    language: 'en',
    design_version: 'absolution-v1',
    ...overrides,
  };
}

function postRequest(body: unknown) {
  return new Request('http://localhost/api/absolution/records', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    completionKey: COMPLETION_KEY,
    burdenKey: 'envy',
    displayName: 'Alice',
    language: 'en',
    ...overrides,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  capturedRow = null;
  maybeResults = [];
  listResult = { data: [], error: null };
  tableCalls = [];
  mockCheckRateLimit.mockReturnValue(null);
  mockResolveIdentity.mockResolvedValue({
    key: `sb:${USER_ID}`,
    userId: USER_ID,
    displayName: 'Alice',
    source: 'supabase',
    email: 'alice@example.com',
  });
});

describe('POST /api/absolution/records', () => {
  it('requires a verified Temple identity', async () => {
    mockResolveIdentity.mockResolvedValue(null);

    const response = await POST(postRequest(validBody()));

    expect(response.status).toBe(401);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('writes a private Supabase record from server-derived identity', async () => {
    const response = await POST(postRequest(validBody()));
    const payload = (await response.json()) as Record<string, any>;

    expect(response.status).toBe(201);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(tableCalls).toEqual(['temple_absolution_records']);
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        identity_key: `sb:${USER_ID}`,
        identity_source: 'supabase',
        supabase_user_id: USER_ID,
        completion_key: COMPLETION_KEY,
        burden_key: 'envy',
        display_name: 'Alice',
        schema_version: 1,
        language: 'en',
        design_version: 'absolution-v1',
      }),
      { onConflict: 'identity_key,completion_key', ignoreDuplicates: true }
    );

    expect(capturedRow).not.toHaveProperty('user_id');
    expect(capturedRow).not.toHaveProperty('issued_at');
    expect(capturedRow?.ticket_number).toMatch(/^[A-Z0-9]{10}$/);

    expect(payload).toMatchObject({
      ok: true,
      replay: false,
      data: {
        id: RECORD_ID,
        completionKey: COMPLETION_KEY,
        ticketNumber: capturedRow?.ticket_number,
        burdenKey: 'envy',
        displayName: 'Alice',
        issuedAt: '2026-11-30T10:00:00.000Z',
        language: 'en',
        designVersion: 'absolution-v1',
      },
    });
    expect(JSON.stringify(payload)).not.toContain(USER_ID);
    expect(JSON.stringify(payload)).not.toContain('identity_key');
  });

  it('keeps Telegram records in the tg namespace without a Supabase id', async () => {
    mockResolveIdentity.mockResolvedValue({
      key: 'tg:100200300',
      userId: '100200300',
      displayName: 'Anna',
      source: 'telegram',
      email: null,
    });

    const response = await POST(
      postRequest(validBody({ displayName: 'Anna' }))
    );

    expect(response.status).toBe(201);
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        identity_key: 'tg:100200300',
        identity_source: 'telegram',
        supabase_user_id: null,
        display_name: 'Anna',
      }),
      expect.anything()
    );
  });

  it('rejects client-supplied identity fields instead of trusting them', async () => {
    for (const field of [
      'userId',
      'telegramId',
      'identityKey',
      'identity_key',
      'supabaseUserId',
    ]) {
      const response = await POST(
        postRequest(validBody({ [field]: 'forged-owner' }))
      );

      expect(response.status).toBe(400);
    }

    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('rejects a burden key outside the allowlist', async () => {
    const response = await POST(
      postRequest(validBody({ burdenKey: 'free-form-confession' }))
    );

    expect(response.status).toBe(400);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('rejects an unsupported certificate language', async () => {
    const response = await POST(
      postRequest(validBody({ language: 'xx' }))
    );

    expect(response.status).toBe(400);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('rejects malformed completion keys and schemas', async () => {
    const shortKey = await POST(
      postRequest(validBody({ completionKey: 'short' }))
    );
    const badSchema = await POST(
      postRequest(validBody({ schemaVersion: 99 }))
    );

    expect(shortKey.status).toBe(400);
    expect(badSchema.status).toBe(400);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('rejects an oversized request before parsing it', async () => {
    const response = await POST(
      postRequest(validBody({ displayName: 'x'.repeat(5000) }))
    );

    expect(response.status).toBe(413);
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it('returns the same record when the completion key is retried', async () => {
    maybeResults = [
      { data: null, error: null },
      { data: recordRow(), error: null },
    ];

    const response = await POST(postRequest(validBody()));
    const payload = (await response.json()) as Record<string, any>;

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      ok: true,
      replay: true,
      data: { id: RECORD_ID, completionKey: COMPLETION_KEY },
    });
    expect(mockUpsert).toHaveBeenCalledTimes(1);
    expect(mockEq).toHaveBeenCalledWith('identity_key', `sb:${USER_ID}`);
    expect(mockEq).toHaveBeenCalledWith('completion_key', COMPLETION_KEY);
  });
});

describe('GET /api/absolution/records', () => {
  it('requires a verified Temple identity', async () => {
    mockResolveIdentity.mockResolvedValue(null);

    const response = await GET(
      new Request('http://localhost/api/absolution/records')
    );

    expect(response.status).toBe(401);
  });

  it('lists only rows for the current identity', async () => {
    listResult = {
      data: [
        recordRow(),
        recordRow({
          id: '33333333-3333-4333-8333-333333333333',
          ticket_number: 'Z9Y8X7W6V5',
        }),
      ],
      error: null,
    };

    const response = await GET(
      new Request('http://localhost/api/absolution/records')
    );
    const payload = (await response.json()) as Record<string, any>;

    expect(response.status).toBe(200);
    expect(payload.data).toHaveLength(2);
    expect(mockEq).toHaveBeenCalledWith('identity_key', `sb:${USER_ID}`);
    expect(JSON.stringify(payload)).not.toContain('identity_key');
    expect(JSON.stringify(payload)).not.toContain(USER_ID);
  });

  it('reads a single record by completion key under the same identity filter', async () => {
    maybeResults = [{ data: recordRow(), error: null }];

    const response = await GET(
      new Request(
        `http://localhost/api/absolution/records?completionKey=${COMPLETION_KEY}`
      )
    );
    const payload = (await response.json()) as Record<string, any>;

    expect(response.status).toBe(200);
    expect(payload.data).toMatchObject({
      id: RECORD_ID,
      completionKey: COMPLETION_KEY,
    });
    expect(mockEq).toHaveBeenCalledWith('identity_key', `sb:${USER_ID}`);
    expect(mockEq).toHaveBeenCalledWith('completion_key', COMPLETION_KEY);
  });

  it('returns 404 for another identity record instead of leaking it', async () => {
    maybeResults = [{ data: null, error: null }];

    const response = await GET(
      new Request(
        'http://localhost/api/absolution/records?id=22222222-2222-4222-8222-222222222222'
      )
    );

    expect(response.status).toBe(404);
    expect(mockEq).toHaveBeenCalledWith('identity_key', `sb:${USER_ID}`);
    expect(mockEq).toHaveBeenCalledWith('id', RECORD_ID);
  });

  it('rejects malformed lookup parameters', async () => {
    const badId = await GET(
      new Request('http://localhost/api/absolution/records?id=not-a-uuid')
    );
    const badKey = await GET(
      new Request(
        'http://localhost/api/absolution/records?completionKey=short'
      )
    );

    expect(badId.status).toBe(400);
    expect(badKey.status).toBe(400);
    expect(mockSelect).not.toHaveBeenCalled();
  });
});
