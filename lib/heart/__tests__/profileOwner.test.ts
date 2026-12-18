/** @jest-environment node */

import { resolveHeartOwnerDetails } from '@/lib/heart/fragments.server';

function clientForLink(row: Record<string, unknown> | null) {
  return {
    from: () => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        is: () => builder,
        maybeSingle: async () => ({ data: row, error: null }),
      };

      return builder;
    },
  };
}

describe('canonical profile heart owner', () => {
  it('uses the linked owner key shared with award requests', async () => {
    const result = await resolveHeartOwnerDetails(
      clientForLink({
        id: 'link-1',
        telegram_user_id: '100200300',
        supabase_user_id: 'user-1',
        revoked_at: null,
      }) as never,
      {
        key: 'sb:user-1',
        userId: 'user-1',
        displayName: 'Owner',
        source: 'supabase',
        email: null,
      }
    );

    expect(result.owner).toEqual({
      type: 'link',
      id: 'link-1',
      supabaseUserId: 'user-1',
    });
    expect(result.link?.telegramUserId).toBe('100200300');
  });

  it('keeps the legacy namespace when no active link exists', async () => {
    const result = await resolveHeartOwnerDetails(clientForLink(null) as never, {
      key: 'tg:100200300',
      userId: '100200300',
      displayName: 'Owner',
      source: 'telegram',
      email: null,
    });

    expect(result).toEqual({
      owner: { type: 'telegram', id: '100200300', supabaseUserId: null },
      link: null,
    });
  });
});
