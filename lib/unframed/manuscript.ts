import { createHash } from 'node:crypto';
import fs from 'fs/promises';
import path from 'path';
import { UNFRAMED_EXPECTED_SHA256, UNFRAMED_SOURCE_PATH } from '@/lib/knowledge/unframed';

export type ManuscriptLoad =
  | { ok: true; content: string; version: string }
  | { ok: false; status: number; error: string };

/**
 * Loads the canonical UNFRAMED manuscript and verifies its integrity hash.
 * Shared by the paid content route and the free preview route so both read
 * exactly the same source text.
 */
export async function loadUnframedManuscript(): Promise<ManuscriptLoad> {
  try {
    // Included explicitly through `outputFileTracingIncludes`; see next.config.js.
    const filePath = path.join(
      /*turbopackIgnore: true*/ process.cwd(),
      UNFRAMED_SOURCE_PATH
    );
    const content = await fs.readFile(filePath, 'utf8');
    const version = createHash('sha256').update(content, 'utf8').digest('hex');

    if (version !== UNFRAMED_EXPECTED_SHA256) {
      console.error('[unframed/manuscript] Manuscript integrity check failed', {
        expected: UNFRAMED_EXPECTED_SHA256,
        actual: version,
      });
      return { ok: false, status: 503, error: 'Manuscript integrity check failed' };
    }

    return { ok: true, content, version };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException)?.code;

    if (code === 'ENOENT') {
      console.error('[unframed/manuscript] Manuscript file is missing');
      return { ok: false, status: 404, error: 'Manuscript not found' };
    }

    console.error('[unframed/manuscript] Failed to read manuscript', error);
    return { ok: false, status: 500, error: 'Manuscript temporarily unavailable' };
  }
}
