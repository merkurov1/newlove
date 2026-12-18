import { callPierrotModel } from '@/lib/pierrot/model';
import {
  PIERO_THINKING_TIMEOUT_MS,
  effectivePieroUsage,
  estimateCostUsd,
  pieroConfigFromEnv,
  pieroLimitStatus,
  truncatePieroReply,
} from './logic';
import { barServiceClient, logBarError, type BarPieroStateRow } from './server';
import type { SupabaseClient } from '@supabase/supabase-js';

export type TriggerKind = 'greeting' | 'reply' | 'silence';
export type TriggerInput = { guestName?: string; targetUserId?: string };

const PIERO_SYSTEM_PROMPT =
  'Ты Пьеро, молчаливый хозяин тихого ночного бара «У Пьеро» на пятнадцать мест. ' +
  'Говори по-русски, коротко (одна-две спокойные фразы), без смайлов, списков и канцелярита. ' +
  'Ты не споришь и не читаешь нотаций; ты замечаешь гостя и отвечаешь по существу. ' +
  'Не упоминай, что ты программа или языковая модель.';

export function isPieroModelConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return Boolean(
    env.DEEPSEEK_API_KEY?.trim() || env.OPENROUTER_API_KEY?.trim() || env.GEMINI_API_KEY?.trim()
  );
}

function currentUtcDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function safeProviderCode(error: unknown): string {
  if (error && typeof error === 'object') {
    const code = (error as { pierrotProviderCode?: unknown }).pierrotProviderCode;
    if (typeof code === 'string' && /^[A-Za-z0-9_.:-]{1,120}$/.test(code)) {
      return code;
    }
  }
  return 'provider_error';
}

function costFromUsage(result: unknown): number | null {
  if (!result || typeof result !== 'object') return null;
  const usage = (result as { usage?: unknown }).usage;
  if (!usage || typeof usage !== 'object') return null;
  const value = usage as {
    promptTokens?: unknown;
    completionTokens?: unknown;
    providerReportedCostUsd?: unknown;
  };
  if (
    typeof value.providerReportedCostUsd === 'number' &&
    Number.isFinite(value.providerReportedCostUsd) &&
    value.providerReportedCostUsd >= 0
  ) {
    return value.providerReportedCostUsd;
  }
  if (
    typeof value.promptTokens === 'number' &&
    Number.isFinite(value.promptTokens) &&
    typeof value.completionTokens === 'number' &&
    Number.isFinite(value.completionTokens)
  ) {
    return estimateCostUsd(value.promptTokens, value.completionTokens);
  }
  return null;
}

async function readPieroState(supabase: SupabaseClient): Promise<BarPieroStateRow | null> {
  const { data, error } = await supabase
    .from('bar_piero_state')
    .select('*')
    .eq('id', 1)
    .maybeSingle();
  if (error) {
    logBarError('piero-state-read', error);
    return null;
  }
  return (data as BarPieroStateRow | null) ?? null;
}

type ClaimResult = {
  claimed: boolean;
  effectiveSpentUsd: number;
  day: string;
};

async function claimPieroRun(
  supabase: SupabaseClient,
  state: BarPieroStateRow | null,
  config: ReturnType<typeof pieroConfigFromEnv>,
  nowMs: number,
  kind: TriggerKind
): Promise<ClaimResult> {
  const day = currentUtcDay(nowMs);
  if (state) {
    const limit = pieroLimitStatus(
      {
        callsThisHour: Number(state.calls_this_hour) || 0,
        hourStartedAtMs: state.hour_started_at ? Date.parse(state.hour_started_at) : null,
        spentTodayUsd: Number(state.spent_today_usd) || 0,
        day: state.day,
      },
      config,
      nowMs
    );
    if (limit.limited) {
      return {
        claimed: false,
        effectiveSpentUsd: 0,
        day,
      };
    }
  }

  const effective = state
    ? effectivePieroUsage(
        {
          callsThisHour: Number(state.calls_this_hour) || 0,
          hourStartedAtMs: state.hour_started_at ? Date.parse(state.hour_started_at) : null,
          spentTodayUsd: Number(state.spent_today_usd) || 0,
          day: state.day,
        },
        nowMs
      )
    : { callsThisHour: 0, spentTodayUsd: 0, day };

  const nowIso = new Date(nowMs).toISOString();
  const hourStillValid =
    state?.hour_started_at &&
    Number.isFinite(Date.parse(state.hour_started_at)) &&
    nowMs - Date.parse(state.hour_started_at) < 3_600_000;
  const hourStartedIso = hourStillValid ? (state.hour_started_at as string) : nowIso;
  const staleIso = new Date(nowMs - PIERO_THINKING_TIMEOUT_MS).toISOString();

  const patch = {
    thinking: true,
    thinking_since: nowIso,
    calls_this_hour: effective.callsThisHour + 1,
    hour_started_at: hourStartedIso,
    spent_today_usd: effective.spentTodayUsd,
    day: effective.day,
    ...(kind === 'silence' ? { last_silence_at: nowIso } : {}),
  };

  const { data, error } = await supabase
    .from('bar_piero_state')
    .update(patch)
    .eq('id', 1)
    .or(`thinking.eq.false,thinking_since.is.null,thinking_since.lt.${staleIso}`)
    .select('id')
    .maybeSingle();

  if (error) {
    // Availability over strict concurrency: a state-table outage must not
    // silence Piero completely. The failure is still logged for operators.
    logBarError('piero-claim', error);
    return {
      claimed: true,
      effectiveSpentUsd: effective.spentTodayUsd,
      day: effective.day,
    };
  }

  if (!data && !state) {
    const { error: insertError } = await supabase
      .from('bar_piero_state')
      .insert({ id: 1, ...patch });
    if (insertError) {
      logBarError('piero-claim-insert', insertError);
      return {
        claimed: true,
        effectiveSpentUsd: effective.spentTodayUsd,
        day: effective.day,
      };
    }
  } else if (!data) {
    // Another trigger is already generating (or just claimed the row).
    return { claimed: false, effectiveSpentUsd: 0, day };
  }

  return {
    claimed: true,
    effectiveSpentUsd: effective.spentTodayUsd,
    day: effective.day,
  };
}

async function finishPieroRun(
  supabase: SupabaseClient,
  input: {
    success: boolean;
    nowMs: number;
    effectiveSpentUsd: number;
    day: string;
    costUsd: number | null;
    errorCode?: string;
  }
): Promise<void> {
  const nowIso = new Date(input.nowMs).toISOString();
  const base = input.success
    ? {
        thinking: false,
        thinking_since: null,
        spent_today_usd: Number((input.effectiveSpentUsd + (input.costUsd ?? 0)).toFixed(6)),
        day: input.day,
      }
    : {
        thinking: false,
        thinking_since: null,
      };
  const optional = input.success
    ? {
        last_call_at: nowIso,
        last_success_at: nowIso,
        last_error_at: null,
        last_error_code: null,
      }
    : {
        last_call_at: nowIso,
        last_error_at: nowIso,
        last_error_code: (input.errorCode ?? 'provider_error').slice(0, 120),
      };

  const { error } = await supabase
    .from('bar_piero_state')
    .update({ ...base, ...optional })
    .eq('id', 1);
  if (!error) return;

  // Older databases may not have the optional operational columns yet. The
  // thinking flag and spend still need to be persisted.
  const { error: fallbackError } = await supabase.from('bar_piero_state').update(base).eq('id', 1);
  if (fallbackError) logBarError('piero-finish', fallbackError);
}

async function loadRecentTranscript(supabase: SupabaseClient, nowMs: number): Promise<string> {
  const sinceIso = new Date(nowMs - 3 * 60_000).toISOString();
  const { data, error } = await supabase
    .from('bar_messages')
    .select('display_name, kind, body, created_at')
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(8);
  if (error) {
    logBarError('piero-context', error);
    return '';
  }
  const rows = [...((data ?? []) as Array<Record<string, unknown>>)].reverse();
  return rows
    .map((row) => {
      const body = typeof row.body === 'string' ? row.body.slice(0, 280).trim() : '';
      if (!body) return '';
      if (row.kind === 'piero') return `Пьеро: ${body}`;
      if (row.kind === 'system') return `[бар] ${body}`;
      const name =
        typeof row.display_name === 'string' && row.display_name.trim()
          ? row.display_name.trim().slice(0, 40)
          : 'Гость';
      return `${name}: ${body}`;
    })
    .filter(Boolean)
    .join('\n');
}

function buildPrompt(kind: TriggerKind, input: TriggerInput, transcript: string): string {
  if (kind === 'greeting') {
    const name = (input.guestName || 'Гость').trim().slice(0, 80) || 'Гость';
    return `В бар только что вошёл новый гость по имени ${name}. Поздоровайся с ним одной короткой фразой.`;
  }

  if (kind === 'silence') {
    const context = transcript ? `\n\nПоследние реплики:\n${transcript}` : '';
    return `В зале стало тихо, но гости всё ещё сидят за стойкой. Скажи одну короткую, тихую фразу, чтобы нарушить молчание.${context}`;
  }

  const context = transcript ? `Недавние реплики в баре:\n${transcript}\n\n` : '';
  return `${context}Гость обратился к тебе, Пьеро. Ответь ему одной короткой, спокойной фразой по существу.`;
}

export async function triggerPiero(kind: TriggerKind, input: TriggerInput = {}): Promise<void> {
  if (!isPieroModelConfigured(process.env)) return;

  const supabase = barServiceClient();
  const startedAt = Date.now();
  let claim: ClaimResult | null = null;

  try {
    const config = pieroConfigFromEnv(process.env);
    const state = await readPieroState(supabase);
    claim = await claimPieroRun(supabase, state, config, startedAt, kind);
    if (!claim.claimed) return;

    const transcript = kind === 'greeting' ? '' : await loadRecentTranscript(supabase, startedAt);
    const prompt = buildPrompt(kind, input, transcript);
    const result = await callPierrotModel(
      PIERO_SYSTEM_PROMPT,
      [{ role: 'user', content: prompt }],
      false,
      { maxOutputTokens: 120 }
    );
    const body = truncatePieroReply(result.reply);
    if (!body) {
      await finishPieroRun(supabase, {
        success: false,
        nowMs: Date.now(),
        effectiveSpentUsd: claim.effectiveSpentUsd,
        day: claim.day,
        costUsd: null,
        errorCode: 'empty_reply',
      });
      return;
    }

    const { error } = await supabase.from('bar_messages').insert({
      user_id: null,
      seat_id: null,
      kind: 'piero',
      display_name: 'Пьеро',
      body,
    });
    if (error) throw error;

    await finishPieroRun(supabase, {
      success: true,
      nowMs: Date.now(),
      effectiveSpentUsd: claim.effectiveSpentUsd,
      day: claim.day,
      costUsd: costFromUsage(result),
    });
  } catch (error) {
    logBarError(`piero-${kind}`, error);
    if (!claim) {
      try {
        const state = await readPieroState(supabase);
        if (state) {
          await finishPieroRun(supabase, {
            success: false,
            nowMs: Date.now(),
            effectiveSpentUsd: Number(state.spent_today_usd) || 0,
            day: state.day ?? currentUtcDay(Date.now()),
            costUsd: null,
            errorCode: safeProviderCode(error),
          });
        }
      } catch (finishError) {
        logBarError(`piero-${kind}-failure-state`, finishError);
      }
      return;
    }
    await finishPieroRun(supabase, {
      success: false,
      nowMs: Date.now(),
      effectiveSpentUsd: claim.effectiveSpentUsd,
      day: claim.day,
      costUsd: null,
      errorCode: safeProviderCode(error),
    });
  }
}

export async function maybeTriggerSilencePiero(input: {
  occupiedCount: number;
  lastMessageAtMs: number | null;
  hallSinceMs: number | null;
  lastSilenceAtIso: string | null;
}): Promise<void> {
  if (input.occupiedCount <= 0) return;
  await triggerPiero('silence');
}
