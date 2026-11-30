import OpenAI from 'openai';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createCastCaptureToken } from '@/lib/cast/captureToken';
import { awardFragments, resolveHeartOwner } from '@/lib/heart/fragments.server';
import { resolveTempleIdentity, type TempleIdentity } from '@/lib/temple/identity';
import { publicTempleTraceMessage } from '@/lib/temple/publicTrace';
import {
  appendTempleAnalyticsCookies,
  tryRecordTempleAnalyticsEvent,
} from '@/lib/temple/analytics.server';
import { templeAnalyticsActionKey } from '@/lib/temple/analytics';

export const runtime = 'nodejs';

const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const supabase = createClient(sbUrl, sbKey);

const DEEPSEEK_MODELS = [process.env.DEEPSEEK_MODEL || 'deepseek-chat'];

const OPENROUTER_DEEPSEEK_MODELS = [
  'deepseek/deepseek-chat',
  'deepseek/deepseek-r1:free',
];

const ALLOWED_ARCHETYPES = [
  'VOID',
  'NOISE',
  'STONE',
  'UNFRAMED',
] as const;

const SCORE_KEYS = [
  'VOID',
  'STONE',
  'NOISE',
  'UNFRAMED',
] as const;

type Language = 'en' | 'ru' | 'de' | 'fr' | 'es';
type Archetype = (typeof ALLOWED_ARCHETYPES)[number];

const MAX_ANSWER_LENGTH = 4000;
const MAX_TOTAL_ANSWER_LENGTH = 24000;

function buildSystemPrompt(language: Language) {
  const langNote =
    language === 'ru'
      ? 'OUTPUT MUST BE IN RUSSIAN.'
      : language === 'de'
        ? 'OUTPUT MUST BE IN GERMAN.'
        : language === 'fr'
          ? 'OUTPUT MUST BE IN FRENCH.'
          : language === 'es'
            ? 'OUTPUT MUST BE IN SPANISH.'
            : 'OUTPUT MUST BE IN ENGLISH.';

  const agencyRules =
    language === 'ru'
      ? `
[ ПРИОРИТЕТНАЯ ДИРЕКТИВА: AGENCY_INDEX ]

1. Вычисли "agency_index" от 0 до 100.
2. Это показатель способности субъекта воспринимать себя как действующего
   субъекта, принимать решения и создавать собственные следующие шаги,
   а не передавать причинность внешним силам.
3. Если пользователь систематически ссылается на судьбу, карму,
   "так вышло", авторитетов или исключительно на позицию жертвы,
   agency_index должен быть низким.
4. При низком agency_index архетип должен быть только VOID или STONE.
5. Не путай интеллектуальность, богатство, образование или красноречие
   с высокой агентностью.
`
      : `
[ PRIORITY DIRECTIVE: AGENCY_INDEX ]

1. Calculate "agency_index" from 0 to 100.
2. It measures the subject's capacity to perceive themselves as an agent,
   make decisions and create their own next steps rather than assigning
   causality to external forces.
3. If the user systematically invokes fate, karma, "it just happened",
   authorities or a purely victim position, agency_index must be low.
4. With a low agency_index the archetype may only be VOID or STONE.
5. Do not confuse intelligence, wealth, education or eloquence with agency.
`;

  return `You are THE MERKUROV ANALYZER.
Tone: cold, clinical, precise and brutally honest.

You analyze a psychological self-reflection protocol.

There are nine reflection answers and one ritual threshold answer.
ANSWER 10 IS NOT AN ANALYTICAL VARIABLE.
It only indicates that the subject agrees to see the result.
This is an interpretive archetype, not a clinical or medical diagnosis.

${agencyRules}

ARCHETYPE DEFINITIONS:

- VOID:
  Apathy, emptiness, short or evasive answers, lack of agency,
  hiding behind "I don't know", emotional absence.

- STONE:
  Heavy past, rigidity, scars, nostalgia as a shield,
  painful memories becoming structural identity.

- NOISE:
  Performance, chaos, social validation, metrics, grandiosity,
  anxiety, rambling and excessive external signalling.

- UNFRAMED:
  High agency, meta-perspective, unusual specificity,
  tolerance of ambiguity, intellectual structure,
  ability to act without requiring external permission.

PROCESS:

1. Analyze answers 1–9.
2. Treat answer 10 only as a ritual threshold.
3. Calculate agency_index from 0 to 100.
4. Determine archetype.
5. Produce scores for all four archetypes from 0 to 100.
6. The scores are comparative indicators, not mathematical probabilities.
7. If agency_index is low, archetype MUST be VOID or STONE.
8. Do not invent biographical facts not present in the answers.

OUTPUT JSON ONLY:

{
  "agency_index": 0,
  "archetype": "VOID",
  "scores": {
    "VOID": 0,
    "STONE": 0,
    "NOISE": 0,
    "UNFRAMED": 0
  },
  "executive_summary": "Two or three concise sentences. Mention the Agency Index.",
  "structural_weaknesses": "Short paragraph.",
  "core_assets": "Short paragraph.",
  "strategic_directive": "One imperative command."
}

REQUIREMENTS:

- agency_index MUST be an integer from 0 to 100.
- scores MUST contain exactly VOID, STONE, NOISE and UNFRAMED.
- every score MUST be an integer from 0 to 100.
- archetype MUST be one of VOID, STONE, NOISE, UNFRAMED.
- all five text fields MUST be strings.
- Do not wrap JSON in markdown.
- Do not add commentary outside JSON.

${langNote}
`;
}

function extractJSON(text: string): unknown {
  const clean = text
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const jsonMatch = clean.match(/\{[\s\S]*\}/m);

  if (!jsonMatch) {
    return null;
  }

  try {
    return JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error('[Cast] JSON parse error:', error);
    return null;
  }
}

function normalizeArchetype(value: unknown): Archetype | null {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim().toUpperCase();

  return ALLOWED_ARCHETYPES.includes(
    normalized as Archetype
  )
    ? (normalized as Archetype)
    : null;
}

function normalizeIntegerScore(value: unknown): number | null {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 100
  ) {
    return null;
  }

  return value;
}

function normalizeText(
  value: unknown,
  maxLength = 3000
): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();

  if (!normalized || normalized.length > maxLength) {
    return null;
  }

  return normalized;
}

function normalizeAnalysis(parsed: unknown) {
  if (!parsed || typeof parsed !== 'object') {
    return null;
  }

  const source = parsed as Record<string, unknown>;

  const archetype = normalizeArchetype(
    source.archetype
  );

  const agencyIndex = normalizeIntegerScore(
    source.agency_index
  );

  if (!archetype || agencyIndex === null) {
    return null;
  }

  if (
    !source.scores ||
    typeof source.scores !== 'object' ||
    Array.isArray(source.scores)
  ) {
    return null;
  }

  const rawScores =
    source.scores as Record<string, unknown>;

  const scores: Record<Archetype, number> = {} as Record<
    Archetype,
    number
  >;

  for (const key of SCORE_KEYS) {
    const value = normalizeIntegerScore(
      rawScores[key]
    );

    if (value === null) {
      return null;
    }

    scores[key] = value;
  }

  const executiveSummary = normalizeText(
    source.executive_summary
  );

  const structuralWeaknesses = normalizeText(
    source.structural_weaknesses
  );

  const coreAssets = normalizeText(
    source.core_assets
  );

  const strategicDirective = normalizeText(
    source.strategic_directive,
    1000
  );

  if (
    !executiveSummary ||
    !structuralWeaknesses ||
    !coreAssets ||
    !strategicDirective
  ) {
    return null;
  }

  if (
    agencyIndex < 35 &&
    archetype !== 'VOID' &&
    archetype !== 'STONE'
  ) {
    return null;
  }

  return {
    agency_index: agencyIndex,
    archetype,
    scores,
    executive_summary: executiveSummary,
    structural_weaknesses: structuralWeaknesses,
    core_assets: coreAssets,
    strategic_directive: strategicDirective,
  };
}

type CastActor = {
  /** UUID only. Telegram numeric ids never enter the Supabase `casts.user_id`. */
  userId: string | null;
  userEmail: string | null;
  userName: string;
  source: 'telegram' | 'supabase' | null;
  /** Kept for privacy-safe analytics hashing; never persisted directly. */
  identity: TempleIdentity | null;
};

/**
 * Cast is a public ritual, so participation does not require an account.
 * When the visitor does present a credential, it is verified server-side and
 * only that verified identity is recorded. A forged token never becomes an
 * identity and never grants anything.
 */
async function resolveCastActor(req: Request): Promise<CastActor> {
  const identity = await resolveTempleIdentity(req, supabase);

  if (!identity) {
    return {
      userId: null,
      userEmail: null,
      userName: 'Visitor',
      source: null,
      identity: null,
    };
  }

  return {
    userId: identity.source === 'supabase' ? identity.userId : null,
    userEmail: identity.source === 'supabase' ? identity.email : null,
    userName: identity.displayName,
    source: identity.source,
    identity,
  };
}

export async function POST(
  req: Request
) {
  try {
    const deepseekKey = (
      process.env.DEEPSEEK_API_KEY || ''
    ).trim();
    const openRouterKey = (
      process.env.OPENROUTER_API_KEY || ''
    ).trim();

    if (!deepseekKey && !openRouterKey) {
      return NextResponse.json(
        {
          error:
            'DeepSeek API key missing.',
        },
        { status: 500 }
      );
    }

    let body: unknown;

    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        {
          error:
            'Invalid request body.',
        },
        { status: 400 }
      );
    }

    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        {
          error:
            'Invalid request body.',
        },
        { status: 400 }
      );
    }

    const source =
      body as Record<string, unknown>;

    const showIdentity = source.show_identity === true;

    const { answers, language } =
      source;

    if (
      language !== 'en' &&
      language !== 'ru' &&
      language !== 'de' &&
      language !== 'fr' &&
      language !== 'es'
    ) {
      return NextResponse.json(
        {
          error:
            'Language must be "en", "ru", "de", "fr" or "es".',
        },
        { status: 400 }
      );
    }

    const lang =
      language as Language;

    if (!Array.isArray(answers)) {
      return NextResponse.json(
        {
          error:
            'Answers are required.',
        },
        { status: 400 }
      );
    }

    if (answers.length !== 10) {
      return NextResponse.json(
        {
          error:
            'Exactly 10 answers are required.',
        },
        { status: 400 }
      );
    }

    const normalizedAnswers =
      answers.map(
        (answer: unknown) =>
          typeof answer === 'string'
            ? answer.trim()
            : ''
      );

    if (
      normalizedAnswers.some(
        answer =>
          answer.length < 3 ||
          answer.length >
            MAX_ANSWER_LENGTH
      )
    ) {
      return NextResponse.json(
        {
          error:
            `Each answer must contain between 3 and ${MAX_ANSWER_LENGTH} characters.`,
        },
        { status: 400 }
      );
    }

    const totalLength =
      normalizedAnswers.reduce(
        (sum, answer) =>
          sum + answer.length,
        0
      );

    if (
      totalLength >
      MAX_TOTAL_ANSWER_LENGTH
    ) {
      return NextResponse.json(
        {
          error:
            'The total Cast payload is too large.',
        },
        { status: 400 }
      );
    }

    const diagnosticAnswers =
      normalizedAnswers.slice(0, 9);

    const thresholdAnswer =
      normalizedAnswers[9];

    const {
      userId,
      userEmail,
      userName,
      identity,
    } = await resolveCastActor(req);

    const attempts: Array<{
      client: OpenAI;
      model: string;
    }> = [];

    if (deepseekKey) {
      const directClient = new OpenAI({
        baseURL: (
          process.env.DEEPSEEK_BASE_URL ||
          'https://api.deepseek.com'
        ).replace(/\/+$/, ''),
        apiKey: deepseekKey,
      });

      for (const model of DEEPSEEK_MODELS) {
        attempts.push({
          client: directClient,
          model,
        });
      }
    }

    if (openRouterKey) {
      const routerClient = new OpenAI({
        baseURL:
          'https://openrouter.ai/api/v1',
        apiKey: openRouterKey,
        defaultHeaders: {
          'HTTP-Referer':
            'https://merkurov.love',
          'X-Title':
            'Digital Temple Cast Protocol',
        },
      });

      for (const model of OPENROUTER_DEEPSEEK_MODELS) {
        attempts.push({
          client: routerClient,
          model,
        });
      }
    }

    const systemPrompt =
      buildSystemPrompt(lang);

    const userText = [
      'REFLECTION ANSWERS:',
      ...diagnosticAnswers.map(
        (
          answer: string,
          index: number
        ) =>
          `${index + 1}. ${answer}`
      ),
      '',
      'RITUAL THRESHOLD:',
      thresholdAnswer,
    ].join('\n');

    let completion: any = null;
    let lastError: unknown = null;

    for (const attempt of attempts) {
      try {
        completion =
          await attempt.client.chat.completions.create(
            {
              model: attempt.model,
              messages: [
                {
                  role: 'system',
                  content:
                    systemPrompt,
                },
                {
                  role: 'user',
                  content:
                    userText,
                },
              ],
              temperature: 0.7,
              response_format: {
                type: 'json_object',
              },
            }
          );

        if (
          completion?.choices?.[0]
            ?.message?.content
        ) {
          break;
        }
      } catch (error: any) {
        console.warn(
          `[Cast] Model ${attempt.model} failed:`,
          error?.message || error
        );

        lastError = error;
      }
    }

    if (!completion) {
      throw (
        lastError ||
        new Error(
          'DeepSeek models are currently unavailable.'
        )
      );
    }

    const rawText =
      completion?.choices?.[0]
        ?.message?.content || '';

    if (!rawText) {
      throw new Error(
        'The Core returned an empty response.'
      );
    }

    const parsed =
      extractJSON(rawText);

    const normalized =
      normalizeAnalysis(parsed);

    if (!normalized) {
      throw new Error(
        'The Core returned an invalid analysis structure.'
      );
    }

    const createdAt =
      new Date().toISOString();

    const {
      data: record,
      error: recordError,
    } = await supabase
      .from('casts')
      .insert({
        user_id: userId,
        email: userEmail,
        // Raw answers are sensitive. A signed-in protocol keeps them in this
        // private, user-scoped record so the owner can retrieve the reading;
        // an anonymous protocol stores only the result and keeps no raw
        // answers after the analysis has been produced.
        answers: userId ? normalizedAnswers : [],
        language: lang,
        analysis: normalized,
        archetype:
          normalized.archetype,
        created_at: createdAt,
      })
      .select('id, created_at')
      .maybeSingle();

    if (recordError) {
      console.error(
        '[Cast] Supabase casts insert error:',
        recordError
      );

      throw new Error(
        'Analysis completed, but the protocol record could not be secured.'
      );
    }

    if (!record?.id) {
      throw new Error(
        'The protocol record was not created.'
      );
    }

    const captureToken =
      createCastCaptureToken(
        record.id,
        record.created_at ||
          createdAt
      );

    const {
      error: templeError,
    } = await supabase
      .from('temple_log')
      .insert({
        user_id: userId,
        author: showIdentity ? userName : 'Anonymous',
        event_type: 'CAST',
        message: publicTempleTraceMessage('CAST', normalized.archetype),
        is_public_identity: showIdentity,
        created_at: createdAt,
      });

    if (templeError) {
      console.error(
        '[Cast] Temple trace insert error:',
        templeError
      );
    }

    // The Cast record and its public Temple trace are already committed. The
    // fragment award is a server-only side effect with a stable event key
    // (`cast:<record id>`), so a retry can only return the duplicate result.
    // It must never repeat the paid AI call, change the Cast limits or fail a
    // successful reading when the heart ledger is unavailable.
    if (identity) {
      try {
        const owner = await resolveHeartOwner(supabase, identity);

        await awardFragments(
          supabase,
          owner,
          'CAST',
          `cast:${record.id}`
        );
      } catch (error) {
        console.warn(
          '[Cast] Heart fragment award skipped:',
          error instanceof Error ? error.message : error
        );
      }
    }

    // Server-derived completion analytics. The public ritual log remains the
    // source of truth; this private event only feeds owner aggregates.
    const analytics = await tryRecordTempleAnalyticsEvent(supabase, req, {
      eventName: 'ritual_complete',
      identity,
      ritual: 'CAST',
      eventKey: templeAnalyticsActionKey('cast', String(record.id)),
    });

    const response = NextResponse.json({
      analysis: normalized,
      archetype:
        normalized.archetype,
      agencyIndex:
        normalized.agency_index,
      recordId: record.id,
      captureToken,
    });

    appendTempleAnalyticsCookies(response, analytics.setCookies);

    return response;
  } catch (error: any) {
    console.error(
      '[Cast] Fatal error:',
      error
    );

    return NextResponse.json(
      {
        error:
          error?.message ||
          'Internal Core Error.',
      },
      { status: 500 }
    );
  }
}
