import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';

import { getServerSupabaseClient } from '@/lib/serverAuth';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { resolveTempleIdentity, type TempleIdentity } from '@/lib/temple/identity';
import {
  ABSOLUTION_BURDEN_KEYS,
  ABSOLUTION_DESIGN_VERSION,
  ABSOLUTION_MAX_BODY_BYTES,
  ABSOLUTION_MAX_HISTORY_ITEMS,
  ABSOLUTION_RECORD_SELECT,
  ABSOLUTION_SCHEMA_VERSION,
  ABSOLUTION_TABLE,
  absolutionRecordFromRow,
  isAbsolutionBurdenKey,
  isTempleLanguage,
  normalizeAbsolutionCompletionKey,
  normalizeAbsolutionDisplayName,
  type AbsolutionRecordRow,
} from '@/lib/absolution/records';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const POST_FIELDS = new Set([
  'completionKey',
  'burdenKey',
  'displayName',
  'language',
  'schemaVersion',
]);
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function noStoreHeaders() {
  return { 'Cache-Control': 'no-store' };
}

function jsonError(error: string, status: number) {
  return NextResponse.json(
    { ok: false, data: null, error },
    { status, headers: noStoreHeaders() }
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function createTicketNumber(): string {
  // A server-issued opaque certificate number. It is not derived from the
  // identity, the completion key or any client-supplied value.
  return randomBytes(5).toString('hex').toUpperCase();
}

function recordResponse(row: AbsolutionRecordRow, replay: boolean, status: number) {
  const record = absolutionRecordFromRow(row);

  if (!record) {
    return jsonError('Absolution record response was invalid', 502);
  }

  return NextResponse.json(
    { ok: true, data: record, replay, error: null },
    { status, headers: noStoreHeaders() }
  );
}

async function resolveIdentity(req: Request) {
  const supabaseAdmin = getServerSupabaseClient({ useServiceRole: true });
  const identity = await resolveTempleIdentity(req, supabaseAdmin);

  return { supabaseAdmin, identity };
}

async function findByIdentityAndKey(
  supabaseAdmin: ReturnType<typeof getServerSupabaseClient>,
  identity: TempleIdentity,
  completionKey: string
) {
  return supabaseAdmin
    .from(ABSOLUTION_TABLE)
    .select(ABSOLUTION_RECORD_SELECT)
    .eq('identity_key', identity.key)
    .eq('completion_key', completionKey)
    .maybeSingle();
}

/**
 * Create or replay one private Absolution certificate for the verified
 * identity on the request.
 *
 * Identity comes only from `resolveTempleIdentity` (signed Telegram session or
 * verified Supabase token). Body fields such as `userId`, `telegramId` or
 * `identityKey` are rejected rather than ignored, so a client cannot smuggle
 * another owner into the row. The composite unique key
 * `(identity_key, completion_key)` makes retries and concurrent taps return the
 * same row.
 */
export async function POST(req: Request) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 1000,
    maxRequests: 30,
    keyPrefix: 'absolution-records-write',
  });

  if (limited) return limited;

  const contentType = req.headers.get('content-type') || '';

  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return jsonError('Content-Type must be application/json', 415);
  }

  const raw = await req.text().catch(() => null);

  if (raw === null) {
    return jsonError('Invalid request body', 400);
  }

  if (Buffer.byteLength(raw, 'utf8') > ABSOLUTION_MAX_BODY_BYTES) {
    return jsonError('Request body is too large', 413);
  }

  let body: unknown;

  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError('Invalid JSON body', 400);
  }

  if (!isPlainObject(body)) {
    return jsonError('JSON object required', 400);
  }

  for (const key of Object.keys(body)) {
    if (!POST_FIELDS.has(key)) {
      return jsonError(`Unsupported field: ${key}`, 400);
    }
  }

  if (
    body.schemaVersion !== undefined &&
    body.schemaVersion !== ABSOLUTION_SCHEMA_VERSION
  ) {
    return jsonError('Unsupported schema version', 400);
  }

  const completionKey = normalizeAbsolutionCompletionKey(body.completionKey);

  if (!completionKey) {
    return jsonError('A valid completionKey is required', 400);
  }

  if (!isAbsolutionBurdenKey(body.burdenKey)) {
    return jsonError(
      `burdenKey must be one of: ${ABSOLUTION_BURDEN_KEYS.join(', ')}`,
      400
    );
  }

  if (!isTempleLanguage(body.language)) {
    return jsonError('language must be one of: en, ru, de, fr, es', 400);
  }

  const displayName = normalizeAbsolutionDisplayName(body.displayName);

  if (!displayName) {
    return jsonError('A valid displayName is required', 400);
  }

  try {
    const { supabaseAdmin, identity } = await resolveIdentity(req);

    if (!identity) {
      return jsonError('A verified Temple identity is required', 401);
    }

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const row = {
        identity_key: identity.key,
        identity_source: identity.source,
        supabase_user_id:
          identity.source === 'supabase' ? identity.userId : null,
        completion_key: completionKey,
        ticket_number: createTicketNumber(),
        burden_key: body.burdenKey,
        display_name: displayName,
        schema_version: ABSOLUTION_SCHEMA_VERSION,
        language: body.language,
        design_version: ABSOLUTION_DESIGN_VERSION,
      };

      const { data, error } = await supabaseAdmin
        .from(ABSOLUTION_TABLE)
        .upsert(row, {
          onConflict: 'identity_key,completion_key',
          ignoreDuplicates: true,
        })
        .select(ABSOLUTION_RECORD_SELECT)
        .maybeSingle();

      if (!error && data) {
        return recordResponse(data as AbsolutionRecordRow, false, 201);
      }

      const existing = await findByIdentityAndKey(
        supabaseAdmin,
        identity,
        completionKey
      );

      if (existing.data) {
        return recordResponse(existing.data as AbsolutionRecordRow, true, 200);
      }

      // A ticket-number collision is the only expected unique violation after
      // the idempotent upsert. Retry with a fresh server-generated ticket.
      if (!error || (error as { code?: string }).code !== '23505') {
        console.error('API POST /api/absolution/records error', error);
        return jsonError('Absolution record could not be saved', 500);
      }
    }

    return jsonError('Absolution record could not be saved', 500);
  } catch (error) {
    console.error('API POST /api/absolution/records unexpected', error);
    return jsonError('Absolution record could not be saved', 500);
  }
}

/**
 * List or read the current identity's private certificates.
 *
 * The identity filter is always applied server-side. `id` and `completionKey`
 * are optional lookup filters, never authorization proof.
 */
export async function GET(req: Request) {
  const limited = checkRateLimit(getClientIp(req), {
    interval: 60 * 1000,
    maxRequests: 60,
    keyPrefix: 'absolution-records-read',
  });

  if (limited) return limited;

  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  const rawCompletionKey = url.searchParams.get('completionKey');

  if (id && rawCompletionKey) {
    return jsonError('Use either id or completionKey, not both', 400);
  }

  if (id && !UUID_PATTERN.test(id)) {
    return jsonError('Invalid record id', 400);
  }

  const completionKey = rawCompletionKey
    ? normalizeAbsolutionCompletionKey(rawCompletionKey)
    : null;

  if (rawCompletionKey && !completionKey) {
    return jsonError('Invalid completionKey', 400);
  }

  try {
    const { supabaseAdmin, identity } = await resolveIdentity(req);

    if (!identity) {
      return jsonError('A verified Temple identity is required', 401);
    }

    if (id || completionKey) {
      let query = supabaseAdmin
        .from(ABSOLUTION_TABLE)
        .select(ABSOLUTION_RECORD_SELECT)
        .eq('identity_key', identity.key);

      if (id) query = query.eq('id', id);
      if (completionKey) query = query.eq('completion_key', completionKey);

      const { data, error } = await query.maybeSingle();

      if (error) {
        console.error('API GET /api/absolution/records error', error);
        return jsonError('Private history is unavailable', 500);
      }

      if (!data) {
        return jsonError('Absolution record not found', 404);
      }

      const record = absolutionRecordFromRow(data);

      if (!record) {
        return jsonError('Absolution record response was invalid', 502);
      }

      return NextResponse.json(
        { ok: true, data: record, error: null },
        { status: 200, headers: noStoreHeaders() }
      );
    }

    const { data, error } = await supabaseAdmin
      .from(ABSOLUTION_TABLE)
      .select(ABSOLUTION_RECORD_SELECT)
      .eq('identity_key', identity.key)
      .order('issued_at', { ascending: false })
      .limit(ABSOLUTION_MAX_HISTORY_ITEMS);

    if (error) {
      console.error('API GET /api/absolution/records error', error);
      return jsonError('Private history is unavailable', 500);
    }

    const records = Array.isArray(data)
      ? data
          .map((row) => absolutionRecordFromRow(row as AbsolutionRecordRow))
          .filter((record) => record !== null)
      : [];

    return NextResponse.json(
      { ok: true, data: records, error: null },
      { status: 200, headers: noStoreHeaders() }
    );
  } catch (error) {
    console.error('API GET /api/absolution/records unexpected', error);
    return jsonError('Private history is unavailable', 500);
  }
}
