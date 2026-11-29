/** @jest-environment node */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(process.cwd(), 'lib/telegram/ecosystem/editorial');
const ROUTES = join(process.cwd(), 'app/api/telegram/ecosystem/editorial');
const MIGRATION = join(process.cwd(), 'migrations/2026-11-28_telegram_editorial_stage2.sql');
const ROLLBACK = join(
  process.cwd(),
  'migrations/rollback/2026-11-28_telegram_editorial_stage2.rollback.sql'
);

function sourceFiles(directory: string, skip: ReadonlySet<string>): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(directory)) {
    if (skip.has(entry)) continue;

    const path = join(directory, entry);

    if (statSync(path).isDirectory()) {
      files.push(...sourceFiles(path, skip));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      files.push(path);
    }
  }

  return files;
}

describe('editorial privacy and gated-publication guards', () => {
  const skip = new Set(['__tests__', 'testing']);
  const files = [...sourceFiles(ROOT, skip), ...sourceFiles(ROUTES, new Set(['__tests__']))];
  const combined = files.map((path) => readFileSync(path, 'utf8')).join('\n');

  it('never imports or queries the private Pierrot Telegram store or transcripts', () => {
    expect(combined).not.toMatch(/\.from\(\s*['"`]pierrot_tg_/);
    expect(combined).not.toMatch(/from\s+['"][^'"]*lib\/pierrot\/telegram\/store/);
    expect(combined).not.toContain('createServiceRoleTelegramAssistantStore');
    expect(combined).not.toMatch(/pierrot_tg_(?:messages|profiles|memories)\s*\./);
  });

  it('never imports Flow or Vigil delivery paths', () => {
    expect(combined).not.toMatch(/from\s+['"][^'"]*lib\/flow\/crosspost/);
    expect(combined).not.toMatch(/from\s+['"][^'"]*lib\/flow\/telegram/);
    expect(combined).not.toMatch(/from\s+['"][^'"]*lib\/vigil\/channelPost/);
    expect(combined).not.toMatch(/from\s+['"][^'"]*lib\/vigil\/channelOutbox/);
    expect(combined).not.toContain('publishVigilChannelPost');
  });

  it('has only one gated channel sender, with no hardcoded recipient', () => {
    const publisher = readFileSync(join(ROOT, 'publication.server.ts'), 'utf8');
    const senderFiles = files.filter((path) => readFileSync(path, 'utf8').includes('api.telegram.org'));

    expect(senderFiles).toEqual([join(ROOT, 'publication.server.ts')]);
    expect(publisher).toContain('resolveEditorialPublishTarget');
    expect(publisher).toContain('claimPublication');
    expect(publisher).toContain('markPublicationSent');
    expect(publisher).not.toContain('TELEGRAM_CHANNEL_ID');
    expect(publisher).not.toContain('TEMPLE_CHANNEL_ID');
    expect(publisher).not.toContain('merkurov_am');
    expect(publisher).not.toContain('heartandangel');
    expect(combined).not.toMatch(/chat_id\s*:\s*['"`]@/);
    expect(combined).not.toMatch(
      /sendTelegramMessage\([^)]*(?:TELEGRAM_CHANNEL_ID|TEMPLE_CHANNEL_ID|merkurov_am|unframed_am|heartandangel)/
    );
  });

  it('has no autonomous mode, cron route or autopublish flag', () => {
    const vercel = readFileSync(join(process.cwd(), 'vercel.json'), 'utf8');

    expect(vercel).not.toContain('telegram-editorial');
    expect(existsSync(join(process.cwd(), 'app/api/cron/telegram-editorial'))).toBe(false);
    expect(existsSync(join(process.cwd(), 'app/api/cron/telegram-editorial/route.ts'))).toBe(false);
    expect(combined).not.toContain('PIERROT_EDITORIAL_AUTOPUBLISH');
    expect(combined).not.toContain('PIERROT_GROUP_');
    expect(combined).not.toMatch(/create table[^;]*outbox/i);
  });

  it('registers a separate publish callback in addition to the four review actions', () => {
    const route = readFileSync(join(process.cwd(), 'app/api/pierrot/route.ts'), 'utf8');

    expect(route).toContain('handleEditorialPublishCallback');
    expect(route).toMatch(/\/\^ed:publish:/);
    expect(route).not.toMatch(/ed:publish:.*(?:owner|chat|user)/i);
  });

  it('only sends review messages to the server-derived owner id in the route', () => {
    const route = readFileSync(join(ROUTES, 'route.ts'), 'utf8');

    expect(route).toContain('sendTelegramMessage(ownerId,');
    expect(route).not.toContain('sendTelegramMessage(body');
    expect(route).not.toContain('sendTelegramMessage(ctx');
    expect(route).not.toContain('sendTelegramMessage(chatId');
    expect(route).not.toContain('sendTelegramMessage(userId');
    expect(route).toContain('publicSend: false');
    expect(route).toContain('published: false');
  });

  it('test-send resolves the owner on the server and never reads a recipient from the body', () => {
    const route = readFileSync(join(ROUTES, 'drafts/[id]/test-send/route.ts'), 'utf8');

    expect(route).toContain('sendTelegramMessage(ownerId,');
    expect(route).toContain("audience: 'owner_private'");
    expect(route).toContain('publicSend: false');
    expect(route).toContain('published: false');
    expect(route).not.toContain('req.json(');
    expect(route).not.toContain('sendTelegramMessage(body');
    expect(route).not.toContain('sendTelegramMessage(chatId');
  });

  it('registers only action + draft UUID callbacks in the bot route', () => {
    const route = readFileSync(join(process.cwd(), 'app/api/pierrot/route.ts'), 'utf8');

    expect(route).toContain('handleEditorialReviewCallback');
    expect(route).toContain('handleEditorialEditCommand');
    expect(route).toContain('/^ed:(approve|edit|skip|delay):');
    expect(route).not.toMatch(/ed:.*(?:owner|chat|user)/i);
  });
});

describe('Stage 2 additive migration', () => {
  const sql = readFileSync(MIGRATION, 'utf8');
  const lower = sql.toLowerCase();
  const tables = [
    'telegram_editorial_events',
    'telegram_editorial_drafts',
    'telegram_editorial_journal',
    'telegram_editorial_manual_covered',
    'telegram_editorial_settings',
  ];

  it('creates the Stage 2 tables only', () => {
    for (const table of tables) {
      expect(lower).toContain(`create table if not exists public.${table}`);
      expect(lower).toContain(`alter table public.${table} enable row level security`);
      expect(lower).toContain(
        `revoke all on table public.${table} from public, anon, authenticated`
      );
    }

    expect(lower).not.toMatch(/alter table public\.(items|distributions|temple_|vigil_)/);
    expect(lower).not.toContain('create table if not exists public.telegram_publications');
    expect(lower).toContain("('editorial_enabled', 'false'::jsonb)");
    expect(lower).toContain("('manual_day', 'false'::jsonb)");
  });

  it('is service_role only and the journal is append-only by grant', () => {
    for (const table of tables) {
      if (table === 'telegram_editorial_journal') continue;
      expect(lower).toContain(`grant all on table public.${table} to service_role`);
    }

    expect(lower).toContain(
      'grant select, insert on table public.telegram_editorial_journal to service_role'
    );
    expect(lower).not.toContain('grant all on table public.telegram_editorial_journal');
    expect(lower).not.toMatch(/grant[^;]*to\s+(anon|authenticated)/);
    expect(lower).not.toContain('security definer');
  });

  it('constrains drafts to review mode and has no auto status', () => {
    expect(lower).toMatch(
      /mode\s+text\s+not null\s+default\s+'review'\s+check\s*\(mode\s*=\s*'review'\)/
    );
    expect(lower).not.toContain("mode in ('review', 'auto')");
    expect(lower).not.toMatch(/status[^;]*'published'/);
  });

  it('has a matching rollback file that drops every new table', () => {
    expect(existsSync(ROLLBACK)).toBe(true);

    const rollback = readFileSync(ROLLBACK, 'utf8').toLowerCase();

    for (const table of tables) {
      expect(rollback).toContain(`drop table if exists public.${table}`);
    }

    expect(rollback).not.toMatch(
      /drop table if exists public\.(items|distributions|temple_|vigil_)/
    );
    expect(rollback).not.toContain('telegram_channels');
  });
});
