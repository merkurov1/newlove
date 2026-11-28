/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import {
  findActiveIdentityLink,
  linkTempleIdentities,
  linkedIdentityKey,
  resolveLinkedIdentityKey,
  unlinkTempleIdentities,
} from '@/lib/temple/identityLinks';

const TELEGRAM = '100200300';
const SUPABASE = '11111111-1111-4111-8111-111111111111';

type Row = Record<string, any>;

function createAdmin(options: { missingLinks?: boolean; carryFails?: boolean } = {}) {
  const links = new Map<string, Row>();
  const claims = new Map<string, Row>();
  const rpcCalls: Array<{ name: string; args: Row }> = [];
  let nextId = 1;

  function build(table: 'links' | 'claims', action: 'select' | 'update' | 'insert' | 'upsert', payload: Row = {}) {
    const conditions: Array<(row: Row) => boolean> = [];
    let columns = '';
    let inserted: Row | null = null;
    let insertError: Row | null = null;

    const rows = table === 'links' ? links : claims;

    const builder: any = {
      eq(column: string, value: unknown) {
        conditions.push((row) => row[column] === value);
        return builder;
      },
      is(column: string, value: unknown) {
        conditions.push((row) =>
          value === null ? row[column] === null || row[column] === undefined : row[column] === value
        );
        return builder;
      },
      select(value?: string) {
        columns = value || '';
        if (table === 'links' && action === 'insert') {
          if (options.missingLinks) {
            return Promise.resolve({ data: null, error: { message: 'missing' } });
          }

          const conflict = Array.from(links.values()).some(
            (row) =>
              row.revoked_at === null &&
              (row.telegram_user_id === payload.telegram_user_id ||
                row.supabase_user_id === payload.supabase_user_id)
          );

          if (conflict) {
            insertError = { message: 'duplicate key', code: '23505' };
          } else {
            inserted = {
              id: `link-${nextId++}`,
              telegram_user_id: payload.telegram_user_id,
              supabase_user_id: payload.supabase_user_id,
              created_at: new Date().toISOString(),
              revoked_at: null,
            };
            links.set(inserted.id, inserted);
          }
        }

        if (table === 'claims' && action === 'upsert') {
          const key = String(payload.identity_key);

          if (!claims.has(key)) {
            claims.set(key, { ...payload });
          }
        }

        return builder;
      },
      single() {
        return terminal();
      },
      maybeSingle() {
        return terminal();
      },
      then(resolve: any, reject: any) {
        return terminal().then(resolve, reject);
      },
    };

    function terminal(): Promise<any> {
      if (table === 'links' && options.missingLinks) {
        return Promise.resolve({ data: null, error: { message: 'relation does not exist' } });
      }

      if (action === 'insert') {
        return Promise.resolve({ data: inserted, error: insertError });
      }

      if (action === 'upsert') {
        const key = String(payload.identity_key);
        if (!claims.has(key)) claims.set(key, { ...payload });
        return Promise.resolve({ data: null, error: null });
      }

      const matching = Array.from(rows.values()).filter((row) =>
        conditions.every((condition) => condition(row))
      );

      if (action === 'update') {
        for (const row of matching) Object.assign(row, payload);
        const row = matching[0] ?? null;
        return Promise.resolve({ data: row, error: null });
      }

      const row = matching[0] ?? null;

      if (!row) return Promise.resolve({ data: null, error: null });

      const data = columns && columns !== '*' ? { ...row } : { ...row };

      return Promise.resolve({ data, error: null });
    }

    return builder;
  }

  return {
    links,
    claims,
    rpcCalls,
    from(table: string) {
      if (table === 'temple_identity_links') {
        return {
          select: (columns?: string) => build('links', 'select').select(columns),
          insert: (payload: Row) => build('links', 'insert', payload),
          update: (payload: Row) => build('links', 'update', payload),
        };
      }

      if (table === 'vigil_spark_claims') {
        return {
          select: (columns?: string) => build('claims', 'select').select(columns),
          upsert: (payload: Row) => build('claims', 'upsert', payload),
        };
      }

      throw new Error(`Unexpected table ${table}`);
    },
    rpc(name: string, args: Row) {
      rpcCalls.push({ name, args });

      if (options.carryFails) {
        return Promise.resolve({ data: null, error: { message: 'carry failed' } });
      }

      const source = claims.get(String(args.p_source_key));
      const last = source?.last_spark_at;

      for (const key of args.p_target_keys as string[]) {
        if (!last) break;
        const existing = claims.get(key);

        if (!existing) {
          claims.set(key, { identity_key: key, last_spark_at: last });
        } else if (String(existing.last_spark_at || '') < String(last)) {
          existing.last_spark_at = last;
        }
      }

      return Promise.resolve({ data: null, error: null });
    },
  };
}

function seedClaim(admin: ReturnType<typeof createAdmin>, key: string, lastSparkAt: string) {
  admin.claims.set(key, {
    identity_key: key,
    display_name: '',
    heart_id: 1,
    last_spark_at: lastSparkAt,
  });
}

describe('explicit Telegram/Supabase identity links', () => {
  it('creates one link for verified ids and seeds the canonical cooldown from the later legacy row', async () => {
    const admin = createAdmin();
    seedClaim(admin, `tg:${TELEGRAM}`, '2026-11-27T10:00:00.000Z');
    seedClaim(admin, `sb:${SUPABASE}`, '2026-11-27T12:00:00.000Z');

    const result = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(admin.links.size).toBe(1);
    expect(result.canonicalKey).toBe(linkedIdentityKey(result.linkId));
    expect(admin.claims.get(result.canonicalKey)?.last_spark_at).toBe(
      '2026-11-27T12:00:00.000Z'
    );
  });

  it('is idempotent and never creates a second link for the same pair', async () => {
    const admin = createAdmin();

    const first = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });
    const second = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    expect(first.ok && second.ok).toBe(true);
    expect(admin.links.size).toBe(1);
    if (second.ok) expect(second.alreadyLinked).toBe(true);
  });

  it('fails closed when either identity is already actively linked elsewhere', async () => {
    const admin = createAdmin();
    admin.links.set('existing', {
      id: 'existing',
      telegram_user_id: TELEGRAM,
      supabase_user_id: '22222222-2222-4222-8222-222222222222',
      revoked_at: null,
    });

    const result = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    expect(result).toEqual({ ok: false, reason: 'conflict' });
    expect(admin.links.size).toBe(1);
  });

  it('resolves only an active link and falls back when the migration is absent', async () => {
    const admin = createAdmin();
    const identity = {
      key: `tg:${TELEGRAM}`,
      userId: TELEGRAM,
      displayName: 'Anna',
      source: 'telegram' as const,
      email: null,
    };

    expect(await resolveLinkedIdentityKey(admin as any, identity)).toBeNull();

    admin.links.set('link-1', {
      id: 'link-1',
      telegram_user_id: TELEGRAM,
      supabase_user_id: SUPABASE,
      revoked_at: null,
    });

    expect(await findActiveIdentityLink(admin as any, identity)).toMatchObject({
      id: 'link-1',
    });
    expect(await resolveLinkedIdentityKey(admin as any, identity)).toBe(
      'lnk:link-1'
    );

    expect(
      await resolveLinkedIdentityKey(createAdmin({ missingLinks: true }) as any, identity)
    ).toBeNull();
  });

  it('carries the canonical cooldown to both legacy keys before unlinking', async () => {
    const admin = createAdmin();
    const linked = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    if (!linked.ok) throw new Error('expected link');

    admin.claims.set(linked.canonicalKey, {
      identity_key: linked.canonicalKey,
      last_spark_at: '2026-11-28T12:00:00.000Z',
    });

    const result = await unlinkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    expect(result.ok).toBe(true);
    expect(admin.rpcCalls).toHaveLength(1);
    expect(admin.rpcCalls[0]).toMatchObject({
      name: 'carry_vigil_cooldown',
      args: {
        p_source_key: linked.canonicalKey,
        p_target_keys: [`tg:${TELEGRAM}`, `sb:${SUPABASE}`],
      },
    });
    expect(admin.claims.get(`tg:${TELEGRAM}`)?.last_spark_at).toBe(
      '2026-11-28T12:00:00.000Z'
    );
    expect(admin.claims.get(`sb:${SUPABASE}`)?.last_spark_at).toBe(
      '2026-11-28T12:00:00.000Z'
    );
    expect(admin.links.get(linked.linkId)?.revoked_at).toBeTruthy();
  });

  it('does not revoke the link when the cooldown carry fails', async () => {
    const admin = createAdmin({ carryFails: true });
    const linked = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    if (!linked.ok) throw new Error('expected link');

    const result = await unlinkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    expect(result).toEqual({ ok: false, reason: 'store_error' });
    expect(admin.links.get(linked.linkId)?.revoked_at).toBeNull();
  });

  it('reuses the same canonical key after unlink and relink', async () => {
    const admin = createAdmin();
    const first = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    if (!first.ok) throw new Error('expected link');

    await unlinkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    const second = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.linkId).toBe(first.linkId);
    expect(second.canonicalKey).toBe(first.canonicalKey);
  });

  it('raises the canonical cooldown to sparks made while unlinked before relinking', async () => {
    const admin = createAdmin();
    const first = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    if (!first.ok) throw new Error('expected link');

    admin.claims.set(first.canonicalKey, {
      identity_key: first.canonicalKey,
      last_spark_at: '2026-11-28T10:00:00.000Z',
    });

    await unlinkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    admin.claims.set(`tg:${TELEGRAM}`, {
      identity_key: `tg:${TELEGRAM}`,
      last_spark_at: '2026-11-28T11:00:00.000Z',
    });

    const relinked = await linkTempleIdentities(admin as any, {
      telegramUserId: TELEGRAM,
      supabaseUserId: SUPABASE,
    });

    expect(relinked.ok).toBe(true);
    expect(admin.claims.get(first.canonicalKey)?.last_spark_at).toBe(
      '2026-11-28T11:00:00.000Z'
    );
  });

  it('never accepts a non-numeric Telegram id or malformed Supabase UUID', async () => {
    const admin = createAdmin();

    expect(
      await linkTempleIdentities(admin as any, {
        telegramUserId: 'Anna',
        supabaseUserId: SUPABASE,
      })
    ).toEqual({ ok: false, reason: 'unavailable' });

    expect(
      await linkTempleIdentities(admin as any, {
        telegramUserId: TELEGRAM,
        supabaseUserId: 'pilgrim@example.com',
      })
    ).toEqual({ ok: false, reason: 'unavailable' });
  });
});
