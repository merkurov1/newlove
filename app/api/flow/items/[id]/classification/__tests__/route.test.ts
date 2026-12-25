/** @jest-environment node */

const mockRequireAdmin = jest.fn(async () => undefined);
jest.mock('@/lib/serverAuth', () => ({
  requireAdminFromRequest: (...args: unknown[]) =>
    mockRequireAdmin(...(args as [])),
}));
jest.mock('@/lib/flow/items-cash', () => ({
  invalidateFlowCache: jest.fn(),
}));

let existing: Record<string, unknown> | null = null;
let updatedPayload: Record<string, unknown> | null = null;

jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => {
      const chain: Record<string, unknown> = {};
      chain.select = () => chain;
      chain.eq = () => chain;
      chain.maybeSingle = async () =>
        updatedPayload
          ? {
              data: {
                id: 'item-1',
                metadata: updatedPayload.metadata,
                updated_at: updatedPayload.updated_at,
              },
              error: null,
            }
          : { data: existing, error: null };
      chain.update = (payload: Record<string, unknown>) => {
        updatedPayload = payload;
        return chain;
      };
      return chain;
    },
  }),
}));

const { PATCH } = require('../route') as {
  PATCH: (
    req: Request,
    context: { params: Promise<{ id: string }> }
  ) => Promise<Response>;
};

function request(body: unknown): Request {
  return new Request(
    'https://www.merkurov.love/api/flow/items/item-1/classification',
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
}

const context = { params: Promise.resolve({ id: 'item-1' }) };

beforeEach(() => {
  jest.clearAllMocks();
  mockRequireAdmin.mockResolvedValue(undefined);
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  existing = {
    id: 'item-1',
    metadata: {
      category: 'heart-and-angel',
      images: ['a.png'],
      crosspost: { telegram: 'done' },
    },
    updated_at: '2026-12-25T00:00:00.000Z',
  };
  updatedPayload = null;
});

describe('PATCH classification', () => {
  it('changes only classification axes and preserves other metadata', async () => {
    const response = await PATCH(
      request({ project: 'heart-and-angel', format: 'strip' }),
      context
    );
    const json = await response.json();

    expect(response.status).toBe(200);
    expect(json.classification).toEqual({
      category: 'heart-and-angel',
      project: 'heart-and-angel',
      format: 'strip',
    });
    expect(updatedPayload?.metadata).toEqual({
      category: 'heart-and-angel',
      images: ['a.png'],
      crosspost: { telegram: 'done' },
      project: 'heart-and-angel',
      format: 'strip',
    });
    // No publication fields are written.
    expect(Object.keys(updatedPayload ?? {}).sort()).toEqual([
      'metadata',
      'updated_at',
    ]);
  });

  it('reset removes only that field', async () => {
    existing = {
      id: 'item-1',
      metadata: { category: 'diary', project: 'temple', format: 'text' },
      updated_at: '2026-12-25T00:00:00.000Z',
    };
    const response = await PATCH(request({ format: null }), context);
    expect(response.status).toBe(200);
    expect(updatedPayload?.metadata).toEqual({
      category: 'diary',
      project: 'temple',
    });
  });

  it('rejects invalid values', async () => {
    const response = await PATCH(request({ project: 'nope' }), context);
    expect(response.status).toBe(400);
    expect(updatedPayload).toBeNull();
  });

  it('blocks non-admin requests', async () => {
    mockRequireAdmin.mockRejectedValue(new Error('no'));
    const response = await PATCH(request({ format: 'strip' }), context);
    expect(response.status).toBe(401);
    expect(updatedPayload).toBeNull();
  });
});
