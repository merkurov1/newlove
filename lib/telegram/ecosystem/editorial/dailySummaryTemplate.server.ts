/**
 * Server-only loader for the active Daily Summary template.
 *
 * Exactly one active row is expected per format. The migration enforces that
 * with a partial unique index, and activation is performed by a database
 * function (or direct owner SQL) rather than by a deploy. Every generation run
 * reads the active row again, so a saved and activated version applies to the
 * next issue.
 *
 * A missing table, an unreachable database, an empty result or an invalid JSON
 * config all resolve to the built-in template. Templates can never break the
 * issue and can never inject a secret into it.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

import { assertServerOnly } from '@/lib/serverOnly';
import {
  DAILY_SUMMARY_TEMPLATE_FORMAT,
  fallbackDailySummaryTemplate,
  normalizeDailySummaryTemplate,
  type DailySummaryTemplateResolution,
} from './dailySummaryTemplate';

assertServerOnly('lib/telegram/ecosystem/editorial/dailySummaryTemplate.server');

export const EDITORIAL_TEMPLATES_TABLE = 'telegram_editorial_templates';

type TemplateRow = {
  version?: unknown;
  config?: unknown;
};

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }

  return 'unknown error';
}

export async function loadActiveDailySummaryTemplate(
  supabase: SupabaseClient
): Promise<DailySummaryTemplateResolution> {
  try {
    const { data, error } = await supabase
      .from(EDITORIAL_TEMPLATES_TABLE)
      .select('version,config')
      .eq('format', DAILY_SUMMARY_TEMPLATE_FORMAT)
      .eq('is_active', true)
      .maybeSingle();

    if (error) {
      return fallbackDailySummaryTemplate('database_error', [errorMessage(error)]);
    }

    if (!data) {
      return fallbackDailySummaryTemplate('not_configured');
    }

    const row = data as TemplateRow;
    const version = Number(row.version);

    if (!Number.isInteger(version) || version <= 0) {
      return fallbackDailySummaryTemplate('invalid_version', [
        'version must be a positive integer.',
      ]);
    }

    const validation = normalizeDailySummaryTemplate(row.config);

    if (!validation.ok) {
      return fallbackDailySummaryTemplate('invalid_config', validation.issues);
    }

    return {
      template: validation.template,
      source: 'database',
      version,
      issues: [],
      reason: null,
    };
  } catch (error) {
    return fallbackDailySummaryTemplate('database_unavailable', [errorMessage(error)]);
  }
}
