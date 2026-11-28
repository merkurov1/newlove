/** @jest-environment node */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(process.cwd(), 'lib/telegram/ecosystem');
const ROUTE = join(process.cwd(), 'app/api/telegram/ecosystem/daily-summary/route.ts');

function sourceFiles(directory: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const stat = statSync(path);

    if (stat.isDirectory()) {
      if (entry === '__tests__') continue;
      files.push(...sourceFiles(path));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      files.push(path);
    }
  }

  return files;
}

describe('Telegram ecosystem Stage 1 security boundaries', () => {
  const files = sourceFiles(ROOT);
  const combined = [...files, ROUTE].map((path) => readFileSync(path, 'utf8')).join('\n');

  it('never imports the private Pierrot Telegram profile store or transcripts', () => {
    expect(combined).not.toContain('pierrot_tg_profiles');
    expect(combined).not.toContain('pierrot_tg_messages');
    expect(combined).not.toContain('pierrot_tg_memories');
    expect(combined).not.toContain('lib/pierrot/telegram/store');
  });

  it('never imports Flow or Vigil delivery paths', () => {
    expect(combined).not.toContain('lib/flow/crosspost');
    expect(combined).not.toContain('lib/flow/telegram');
    expect(combined).not.toContain('lib/vigil/channelPost');
    expect(combined).not.toContain('lib/vigil/channelOutbox');
    expect(combined).not.toContain('publishVigilChannelPost');
  });

  it('never uses a channel or group as a send target', () => {
    expect(combined).not.toMatch(/sendMessage\([^)]*TELEGRAM_CHANNEL_ID/);
    expect(combined).not.toMatch(/sendMessage\([^)]*merkurov_am/);
    expect(combined).not.toMatch(/sendMessage\([^)]*heartandangel/);
    expect(combined).not.toMatch(/chat_id\s*:\s*['"]@/);
  });

  it('does not log or contain obvious token values', () => {
    expect(combined).not.toMatch(/bot\d{6,}:[A-Za-z0-9_-]{20,}/);
    expect(combined).not.toContain('SUPABASE_SERVICE_ROLE_KEY=');
  });
});
