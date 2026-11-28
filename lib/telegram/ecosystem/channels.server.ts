import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  TELEGRAM_CHANNELS_TABLE,
  buildChannelRegistry,
  type ChannelRegistry,
  type ChannelRegistryRow,
} from '@/lib/telegram/ecosystem/channels';

assertServerOnly('lib/telegram/ecosystem/channels.server');

/**
 * Reads the additive channel registry. A missing table is not an error: the
 * caller receives the env-based fallback registry, where unproven numeric ids
 * stay unresolved. This function never sends anything.
 */
export async function loadChannelRegistry(
  supabase: SupabaseClient,
  env: NodeJS.ProcessEnv = process.env
): Promise<ChannelRegistry> {
  try {
    const { data, error } = await supabase
      .from(TELEGRAM_CHANNELS_TABLE)
      .select('channel_key,telegram_chat_id,username,role,bot_token_env,enabled,evidence');

    if (error) {
      return buildChannelRegistry({ env, rows: [], tableAvailable: false });
    }

    return buildChannelRegistry({
      env,
      rows: (data ?? []) as ChannelRegistryRow[],
      tableAvailable: true,
    });
  } catch {
    return buildChannelRegistry({ env, rows: [], tableAvailable: false });
  }
}
