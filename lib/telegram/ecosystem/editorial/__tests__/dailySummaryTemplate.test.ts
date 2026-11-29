/** @jest-environment node */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { SupabaseClient } from '@supabase/supabase-js';

import {
  DAILY_SUMMARY_REQUIRED_BLOCKS,
  DEFAULT_DAILY_SUMMARY_TEMPLATE,
  fallbackDailySummaryTemplate,
  normalizeDailySummaryTemplate,
  type DailySummaryTemplate,
} from '../dailySummaryTemplate';
import { loadActiveDailySummaryTemplate } from '../dailySummaryTemplate.server';

function cloneDefault(): DailySummaryTemplate {
  return JSON.parse(JSON.stringify(DEFAULT_DAILY_SUMMARY_TEMPLATE)) as DailySummaryTemplate;
}

function configWithout(type: string): DailySummaryTemplate {
  const template = cloneDefault();

  template.blocks = template.blocks.filter((block) => block.type !== type);
  return template;
}

type Call = unknown[];

function fakeSupabase(response: unknown, calls: Call[] = [], throwOnFrom = false) {
  const builder = {
    select(columns: string) {
      calls.push(['select', columns]);
      return builder;
    },
    eq(column: string, value: unknown) {
      calls.push(['eq', column, value]);
      return builder;
    },
    async maybeSingle() {
      return response;
    },
  };

  const client = {
    from(table: string) {
      calls.push(['from', table]);

      if (throwOnFrom) throw new Error('database is down');

      return builder;
    },
  };

  return { client: client as unknown as SupabaseClient, calls };
}

describe('Daily Summary template schema', () => {
  it('keeps the built-in template valid and in the current order', () => {
    const validation = normalizeDailySummaryTemplate(DEFAULT_DAILY_SUMMARY_TEMPLATE);

    expect(validation.ok).toBe(true);
    expect(validation.template).toEqual(DEFAULT_DAILY_SUMMARY_TEMPLATE);
    expect(validation.template.blocks.map((block) => block.type)).toEqual([
      'headline',
      'context',
      'flow',
      'temple',
      'projects',
      'observation',
      'sources',
    ]);
  });

  it('accepts custom order, headings, disabled optional blocks and static text', () => {
    const custom = cloneDefault();
    const flow = custom.blocks.find((block) => block.type === 'flow');
    const temple = custom.blocks.find((block) => block.type === 'temple');
    const observation = custom.blocks.find((block) => block.type === 'observation');
    const sources = custom.blocks.find((block) => block.type === 'sources');

    if (!flow || !temple || !observation || !sources) throw new Error('fixture blocks missing');

    flow.heading = 'Поток недели';
    flow.maxItems = 1;
    temple.enabled = false;
    observation.prefix = 'Комментарий Пьеро: ';
    sources.prefix = 'Основания: ';
    custom.blocks = [
      sources,
      observation,
      flow,
      ...custom.blocks.filter((block) => !['sources', 'observation', 'flow'].includes(block.type)),
    ];

    const validation = normalizeDailySummaryTemplate(custom);

    expect(validation.ok).toBe(true);
    expect(validation.template.blocks[0].type).toBe('sources');
    expect(validation.template.blocks.map((block) => block.type)).toContain('temple');
    expect(validation.template.blocks.find((block) => block.type === 'temple')).toMatchObject({
      enabled: false,
    });
    expect(validation.template.blocks.find((block) => block.type === 'flow')).toMatchObject({
      heading: 'Поток недели',
      maxItems: 1,
    });
    expect(validation.template.blocks.find((block) => block.type === 'observation')).toMatchObject({
      prefix: 'Комментарий Пьеро: ',
    });
  });

  for (const type of DAILY_SUMMARY_REQUIRED_BLOCKS) {
    it(`rejects a template without the required ${type} block`, () => {
      const validation = normalizeDailySummaryTemplate(configWithout(type));

      expect(validation.ok).toBe(false);
      expect(validation.issues.join(' ')).toContain(type);
      expect(validation.template).toEqual(DEFAULT_DAILY_SUMMARY_TEMPLATE);
    });
  }

  it('rejects disabling a required block', () => {
    const custom = cloneDefault();
    const headline = custom.blocks.find((block) => block.type === 'headline');

    if (!headline) throw new Error('headline missing');
    headline.enabled = false;

    const validation = normalizeDailySummaryTemplate(custom);

    expect(validation.ok).toBe(false);
    expect(validation.issues.join(' ')).toContain('headline');
  });

  it('rejects unknown, duplicate and structurally invalid blocks', () => {
    const unknown = {
      ...cloneDefault(),
      blocks: [{ type: 'footer', enabled: true }, ...cloneDefault().blocks],
    };
    const duplicate = {
      ...cloneDefault(),
      blocks: [...cloneDefault().blocks, cloneDefault().blocks[0]],
    };
    const badLevel = cloneDefault();
    const headline = badLevel.blocks[0];
    if (headline.type !== 'headline') throw new Error('headline missing');
    headline.level = 7 as 1;

    expect(normalizeDailySummaryTemplate(unknown).ok).toBe(false);
    expect(normalizeDailySummaryTemplate(duplicate).ok).toBe(false);
    expect(normalizeDailySummaryTemplate(badLevel).ok).toBe(false);
    expect(normalizeDailySummaryTemplate({ blocks: 'nope' }).ok).toBe(false);
    expect(normalizeDailySummaryTemplate(null).ok).toBe(false);
  });

  it('rejects URLs and credential-like values in template text', () => {
    const withUrl = cloneDefault();
    const observation = withUrl.blocks.find((block) => block.type === 'observation');

    if (!observation) throw new Error('observation missing');
    observation.multipleFacts = 'see https://example.com';

    const withSecret = cloneDefault();
    const sources = withSecret.blocks.find((block) => block.type === 'sources');

    if (!sources) throw new Error('sources missing');
    sources.prefix = 'service_role ';

    const withNumber = cloneDefault();
    const headline = withNumber.blocks.find((block) => block.type === 'headline');

    if (!headline) throw new Error('headline missing');
    withNumber.fallbackTitles.flow = 'Flow 2.0';

    expect(normalizeDailySummaryTemplate(withUrl).ok).toBe(false);
    expect(normalizeDailySummaryTemplate(withSecret).ok).toBe(false);
    expect(normalizeDailySummaryTemplate(withNumber).ok).toBe(false);
  });
});

describe('active Daily Summary template selection', () => {
  it('reads the active daily_summary row and returns the database version', async () => {
    const calls: Call[] = [];
    const config = cloneDefault();
    const flow = config.blocks.find((block) => block.type === 'flow');

    if (!flow) throw new Error('flow missing');
    flow.heading = 'Из базы';

    const { client } = fakeSupabase({ data: { version: 4, config }, error: null }, calls);
    const resolved = await loadActiveDailySummaryTemplate(client);

    expect(calls).toContainEqual(['from', 'telegram_editorial_templates']);
    expect(calls).toContainEqual(['eq', 'format', 'daily_summary']);
    expect(calls).toContainEqual(['eq', 'is_active', true]);
    expect(resolved).toMatchObject({ source: 'database', version: 4, reason: null });
    expect(resolved.template.blocks.find((block) => block.type === 'flow')).toMatchObject({
      heading: 'Из базы',
    });
  });

  it('falls back when no active row exists', async () => {
    const { client } = fakeSupabase({ data: null, error: null });
    const resolved = await loadActiveDailySummaryTemplate(client);

    expect(resolved.source).toBe('fallback');
    expect(resolved.version).toBe(0);
    expect(resolved.reason).toBe('not_configured');
    expect(resolved.template).toEqual(DEFAULT_DAILY_SUMMARY_TEMPLATE);
  });

  it('falls back when the template query fails', async () => {
    const { client } = fakeSupabase({ data: null, error: { message: 'relation missing' } });
    const resolved = await loadActiveDailySummaryTemplate(client);

    expect(resolved.source).toBe('fallback');
    expect(resolved.reason).toBe('database_error');
    expect(resolved.issues.join(' ')).toContain('relation missing');
    expect(resolved.template).toEqual(DEFAULT_DAILY_SUMMARY_TEMPLATE);
  });

  it('falls back when the database client throws', async () => {
    const { client } = fakeSupabase({ data: null, error: null }, [], true);
    const resolved = await loadActiveDailySummaryTemplate(client);

    expect(resolved.source).toBe('fallback');
    expect(resolved.reason).toBe('database_unavailable');
    expect(resolved.template).toEqual(DEFAULT_DAILY_SUMMARY_TEMPLATE);
  });

  it('falls back when the stored config is damaged', async () => {
    const broken = configWithout('headline');
    const { client } = fakeSupabase({ data: { version: 9, config: broken }, error: null });
    const resolved = await loadActiveDailySummaryTemplate(client);

    expect(resolved.source).toBe('fallback');
    expect(resolved.reason).toBe('invalid_config');
    expect(resolved.issues.join(' ')).toContain('headline');
    expect(resolved.template).toEqual(DEFAULT_DAILY_SUMMARY_TEMPLATE);
  });

  it('exposes a deterministic fallback helper', () => {
    const first = fallbackDailySummaryTemplate('not_configured');
    const second = fallbackDailySummaryTemplate('not_configured');

    expect(first).toEqual(second);
    expect(first.template).not.toBe(second.template);
  });
});

describe('Daily Summary template migration', () => {
  const migration = join(process.cwd(), 'migrations/2026-11-29_telegram_editorial_templates.sql');
  const rollback = join(
    process.cwd(),
    'migrations/rollback/2026-11-29_telegram_editorial_templates.rollback.sql'
  );

  it('is additive, RLS-enabled and service-role only', () => {
    const sql = readFileSync(migration, 'utf8');
    const lower = sql.toLowerCase();

    expect(lower).toContain('create table if not exists public.telegram_editorial_templates');
    expect(lower).toContain(
      'alter table public.telegram_editorial_templates enable row level security'
    );
    expect(lower).toContain(
      'revoke all on table public.telegram_editorial_templates from public, anon, authenticated'
    );
    expect(lower).toContain(
      'grant all on table public.telegram_editorial_templates to service_role'
    );
    expect(lower).not.toMatch(/grant[^;]*to\s+(anon|authenticated)/);
    expect(lower).not.toMatch(/alter table public\.(items|distributions|temple_|vigil_)/);
    expect(lower).not.toContain('drop table');
  });

  it('seeds the current daily format as version 1 and has one active row per format', () => {
    const sql = readFileSync(migration, 'utf8');

    expect(sql).toContain("'daily_summary',\n  1,");
    expect(sql).toContain('"type": "headline"');
    expect(sql).toContain('"heading": "Flow"');
    expect(sql).toContain('"heading": "Сегодня в Храме"');
    expect(sql).toContain('"heading": "Проекты"');
    expect(sql).toContain('where is_active');
  });

  it('seeds exactly the built-in default config', () => {
    const sql = readFileSync(migration, 'utf8');
    const match = sql.match(/'(\{\s*"schemaVersion"[\s\S]*?\})'::jsonb/);

    if (!match) throw new Error('seed config not found');

    expect(JSON.parse(match[1])).toEqual(DEFAULT_DAILY_SUMMARY_TEMPLATE);
  });

  it('provides a service-role-only activation function', () => {
    const sql = readFileSync(migration, 'utf8');
    const lower = sql.toLowerCase();

    expect(lower).toContain(
      'create or replace function public.telegram_editorial_activate_template'
    );
    expect(lower).toContain('security invoker');
    expect(lower).not.toContain('security definer');
    expect(lower).toContain(
      'revoke all on function public.telegram_editorial_activate_template(text, integer)'
    );
    expect(lower).toContain(
      'grant execute on function public.telegram_editorial_activate_template(text, integer)'
    );
  });

  it('has a matching rollback that restores the built-in fallback', () => {
    expect(existsSync(rollback)).toBe(true);

    const sql = readFileSync(rollback, 'utf8').toLowerCase();

    expect(sql).toContain('drop function if exists public.telegram_editorial_activate_template');
    expect(sql).toContain('drop table if exists public.telegram_editorial_templates');
    expect(sql).not.toMatch(/drop table if exists public\.(items|distributions|temple_|vigil_)/);
  });
});
