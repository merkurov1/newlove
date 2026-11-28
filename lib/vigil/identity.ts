import type { SupabaseClient } from '@supabase/supabase-js';

import {
  resolveTempleIdentity,
  type TempleIdentity,
} from '@/lib/temple/identity';
import { resolveLinkedIdentityKey } from '@/lib/temple/identityLinks';

export type VigilIdentity = TempleIdentity;

/**
 * Vigil identity is the shared Temple identity.
 *
 * Credentials are always verified by `resolveTempleIdentity`. Only after that
 * verification, an explicitly linked pair may resolve to one canonical `lnk:`
 * cooldown key. The link table is never a substitute for credentials and is
 * never consulted by username, display name or email. When the additive link
 * migration is absent, the legacy `tg:` / `sb:` key is used unchanged.
 */
export async function resolveVigilIdentity(
  request: Request,
  supabaseAdmin: SupabaseClient,
  bodyToken?: string | null
): Promise<VigilIdentity | null> {
  const identity = await resolveTempleIdentity(
    request,
    supabaseAdmin,
    bodyToken
  );

  if (!identity) return null;

  const linkedKey = await resolveLinkedIdentityKey(supabaseAdmin, identity);

  return linkedKey ? { ...identity, key: linkedKey } : identity;
}
