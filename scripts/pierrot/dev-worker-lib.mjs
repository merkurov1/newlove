/**
 * Pure helpers for the Pierrot Dev worker. Kept separate from the worker entry
 * point so readiness, version comparison and OpenCode cost parsing can be
 * tested without starting the polling loop.
 */

export function parseVersion(value) {
  const match = String(value || '').match(/(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * One persistent integration branch for incremental tasks. Mirrors
 * lib/pierrot/dev/workbench/executionMode.ts and the additive migration.
 */
export const INCREMENTAL_INTEGRATION_BRANCH = 'pierrot/dev/integration';

export function isIncrementalTask(task) {
  if (!task) return false;
  if (String(task.id || '') === 'bb0af8a7-2930-4870-a7cf-cc7f6f855826') return false;
  return String(task.executionMode || '').toLowerCase() === 'incremental';
}

/**
 * Local pre-commit baseline gate for incremental tasks.
 *
 * The executor reports the commands it actually ran. A failed command or no
 * passing command blocks the commit, so a broken state is never pushed to the
 * shared integration branch as a successful task. The full suite and build are
 * deliberately left to the explicit release workflow.
 */
export function evaluateIncrementalBaseline(report) {
  const commands = Array.isArray(report?.commands) ? report.commands.slice(0, 30) : [];
  const normalized = [];
  for (const raw of commands) {
    if (!raw || typeof raw !== 'object') continue;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 240) : '';
    const status = typeof raw.status === 'string' ? raw.status.trim().toLowerCase() : '';
    if (!name || !['passed', 'failed', 'skipped'].includes(status)) continue;
    normalized.push({
      name,
      status,
      detail: typeof raw.detail === 'string' ? raw.detail.slice(0, 1000) : '',
    });
  }
  const passed = normalized.filter((command) => command.status === 'passed').map((c) => c.name);
  const failed = normalized.filter((command) => command.status === 'failed').map((c) => c.name);
  const skipped = normalized.filter((command) => command.status === 'skipped').map((c) => c.name);
  const status = failed.length > 0 ? 'failed' : passed.length > 0 ? 'passed' : 'not_run';
  const reason =
    status === 'failed'
      ? `Baseline command(s) failed: ${failed.join(', ')}. The task was not committed.`
      : status === 'passed'
        ? `Baseline command(s) passed: ${passed.join(', ')}.`
        : skipped.length > 0
          ? `Only skipped baseline command(s) were reported: ${skipped.join(', ')}.`
          : 'No baseline command was reported.';
  return { status, commands: normalized, passed, failed, skipped, reason };
}

export function baselineBlocksIncrementalCommit(baseline) {
  return !baseline || baseline.status !== 'passed';
}

const REDACTED = '[redacted]';

const SECRET_PATTERNS = [
  [/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{12,}\b/g, REDACTED],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, REDACTED],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, REDACTED],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, REDACTED],
  [/\b(bot)\d+:[A-Za-z0-9_-]{10,}\b/gi, `$1${REDACTED}`],
  [/(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi, `$1${REDACTED}@`],
  [
    /((?:authorization|proxy-authorization)\s*[:=]\s*)(?:bearer|basic|token)\s+[^\s,;"'`]+/gi,
    `$1${REDACTED}`,
  ],
  [
    /((?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|password|passwd|secret)\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;"'`]+)/gi,
    `$1${REDACTED}`,
  ],
  [/([?&](?:token|api[_-]?key|key|secret|signature|sig|password)=)[^&\s]+/gi, `$1${REDACTED}`],
];

/**
 * Remove credential-shaped text from any diagnostic that might be persisted or
 * printed. Known environment secret values are applied first; the generic
 * patterns are defence in depth for provider/tool output the worker has never
 * seen. Only the redacted text is ever logged or sent to the API.
 */
export function redactSecrets(value, secretValues = []) {
  let text = typeof value === 'string' ? value : String(value ?? '');
  for (const secret of secretValues) {
    const candidate = typeof secret === 'string' ? secret.trim() : '';
    if (candidate.length >= 8) text = text.split(candidate).join(REDACTED);
  }
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    text = text.replace(pattern, replacement);
  }
  return text;
}

/**
 * Redact an arbitrary JSON-safe value before it is persisted to an outbox file,
 * an outcome artifact or the API. Diagnostics are already redacted when built;
 * this is the defence-in-depth guarantee for error messages that originate from
 * git/gh/API text the worker did not construct itself.
 */
export function sanitizeJsonValue(value, secretValues = []) {
  let json;
  try {
    json = JSON.stringify(value);
  } catch {
    return null;
  }
  if (typeof json !== 'string') return null;
  try {
    return JSON.parse(redactSecrets(json, secretValues));
  } catch {
    return null;
  }
}

function clip(value, limit) {
  const text = typeof value === 'string' ? value : String(value ?? '');
  if (text.length <= limit) return text;
  return text.slice(-limit);
}

function firstText(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (value && typeof value === 'object') {
      const nested = firstText(
        value.message,
        value.description,
        value.data?.message,
        value.error?.message,
        value.cause?.message,
        value.name
      );
      if (nested) return nested;
    }
  }
  return '';
}

function parseJsonObjectLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return null;
  try {
    const value = JSON.parse(trimmed);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * OpenCode `--format json` keeps machine-readable tool/error events on stdout
 * and may also write a human-readable fatal error to stderr. The previous
 * worker kept only one combined excerpt, so an exit code 1 could not be
 * attributed to a specific provider error or failed tool call. This helper
 * extracts those details into a bounded, redacted structure.
 *
 * `success` is deliberately false for every non-zero exit, even when a model
 * report exists: a non-zero executor exit must never be treated as success.
 */
export function extractOpenCodeDiagnostics(input = {}) {
  const code = typeof input.code === 'number' ? input.code : null;
  const signal = typeof input.signal === 'string' ? input.signal : null;
  const timedOut = input.timedOut === true;
  const cancelled = input.cancelled === true;
  const truncated = input.truncated === true;
  const secrets = Array.isArray(input.secrets) ? input.secrets : [];
  const redact = (value, limit) => clip(redactSecrets(value, secrets), limit);

  const stdout = String(input.stdout || '');
  const stderr = String(input.stderr || '').replace(/\x1b\[[0-9;]*m/g, '');
  const toolFailures = [];
  const errorEvents = [];

  for (const line of stdout.split('\n')) {
    const event = parseJsonObjectLine(line);
    if (!event) continue;
    const part = event.part && typeof event.part === 'object' ? event.part : null;
    const state = part?.state && typeof part.state === 'object' ? part.state : null;
    const type = String(event.type || part?.type || '').toLowerCase();

    const errorValue =
      event.error ??
      event.part?.error ??
      state?.error ??
      (type.includes('error') ? (event.part ?? event) : null);
    const isTool =
      part?.type === 'tool' ||
      part?.type === 'tool_result' ||
      type === 'tool_use' ||
      type === 'tool_result' ||
      typeof part?.tool === 'string';
    const toolFailed =
      isTool &&
      (state?.status === 'error' ||
        part?.status === 'error' ||
        Boolean(state?.error) ||
        Boolean(part?.error) ||
        part?.isError === true);

    if (toolFailed && toolFailures.length < 5) {
      const command = firstText(
        state?.input?.command,
        state?.input?.cmd,
        part?.input?.command,
        part?.input?.cmd
      );
      const failureText = firstText(
        state?.error,
        part?.error,
        state?.output,
        part?.output,
        state?.result,
        part?.result
      );
      toolFailures.push({
        tool: redact(firstText(part?.tool, part?.name, state?.title, 'tool'), 80),
        command: redact(command, 240),
        status: redact(firstText(state?.status, part?.status, 'error'), 40),
        message: redact(failureText || 'Tool call failed without a message.', 400),
        outputTail: redact(clip(firstText(state?.output, part?.output, failureText), 400), 400),
      });
      // A failed tool call is reported through toolFailures, not as a second
      // provider/session error event. Otherwise every tool error would mask the
      // actual provider error that caused the non-zero exit.
      continue;
    }

    const isErrorEvent =
      !isTool &&
      (Boolean(errorValue) ||
        /(?:^|[_\-.])(?:error|failed|failure|abort)(?:$|[_\-.:])/.test(type) ||
        /error|failed|failure|abort/i.test(String(part?.reason || event.reason || '')) ||
        state?.status === 'error' ||
        part?.status === 'error' ||
        part?.type === 'error');

    if (isErrorEvent && errorEvents.length < 5) {
      const message = firstText(
        errorValue,
        event.message,
        event.description,
        event.part?.message,
        event.reason,
        part?.reason,
        state?.message
      );
      const name = firstText(event.name, event.error?.name, event.part?.name, state?.name, type);
      if (message || name) {
        errorEvents.push({
          type: redact(type || 'error', 80),
          name: redact(name || 'error', 120),
          message: redact(message || 'OpenCode emitted an error event.', 500),
        });
      }
    }
  }

  const stderrLines = stderr
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const stderrErrorLines = stderrLines
    .filter((line) =>
      /\b(error|failed|failure|fatal|panic|exception|abort|denied|cannot|unable)\b/i.test(line)
    )
    .slice(-6)
    .map((line) => redact(line, 500));

  let cause;
  if (timedOut) {
    cause = {
      code: 'OPENCODE_TIMEOUT',
      summary: 'OpenCode exceeded the execution deadline and was terminated.',
    };
  } else if (cancelled) {
    cause = {
      code: 'OPENCODE_CANCELLED',
      summary: 'OpenCode was cancelled by the owner or a shutdown signal.',
    };
  } else if (errorEvents.length > 0) {
    const first = errorEvents[0];
    cause = {
      code: 'OPENCODE_ERROR_EVENT',
      summary: `${first.name}: ${first.message}`.slice(0, 800),
    };
  } else if (toolFailures.length > 0) {
    const first = toolFailures[0];
    cause = {
      code: 'OPENCODE_TOOL_FAILURE',
      summary: `${first.tool}${first.command ? ` (${first.command})` : ''}: ${first.message}`.slice(
        0,
        800
      ),
    };
  } else if (stderrErrorLines.length > 0) {
    cause = {
      code: 'OPENCODE_STDERR_ERROR',
      summary: stderrErrorLines[stderrErrorLines.length - 1].slice(0, 800),
    };
  } else if (code !== null && code !== 0) {
    const lastLine = stderrLines[stderrLines.length - 1];
    cause = {
      code: 'OPENCODE_NONZERO_EXIT',
      summary: `OpenCode exited with code ${code} without a structured tool/provider error.${
        lastLine ? ` Last stderr: ${redact(lastLine, 500)}` : ''
      }`,
    };
  } else {
    cause = { code: 'NONE', summary: 'OpenCode completed successfully.' };
  }

  return {
    version: 1,
    success: code === 0 && !timedOut && !cancelled,
    exitCode: code,
    signal,
    timedOut,
    cancelled,
    truncated,
    cause,
    stderrTail: redact(clip(stderr, 3000), 3000),
    stderrErrorLines,
    stdoutTail: redact(clip(stdout, 1000), 1000),
    toolFailures,
    errorEvents,
    counts: {
      stderrLines: stderrLines.length,
      toolFailures: toolFailures.length,
      errorEvents: errorEvents.length,
    },
  };
}

/** A non-zero exit, timeout or cancellation is never a successful execution. */
export function isOpenCodeSuccess(result) {
  return Boolean(
    result && result.code === 0 && result.timedOut !== true && result.cancelled !== true
  );
}

export function isVersionAtLeast(actual, minimum) {
  const a = parseVersion(actual);
  const b = parseVersion(minimum);
  if (!a || !b) return false;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] > b[index]) return true;
    if (a[index] < b[index]) return false;
  }
  return true;
}

export function providerFromModel(model) {
  const value = String(model || '').trim();
  if (!value || !value.includes('/')) return null;
  return value.split('/')[0].trim().toLowerCase() || null;
}

/**
 * The Dev executor is DeepSeek-primary by policy. DeepSeek is the only allowed
 * executor provider: a workflow, repository variable or shell environment that
 * selects any other provider or model must stop the run before a task is
 * claimed. There is no automatic fallback to OpenAI or to another model.
 *
 * The pinned model is the one that is actually available to the stored
 * OpenCode DeepSeek login used by this workspace. Do not invent model ids.
 */
export const REQUIRED_DEV_PROVIDER = 'deepseek';
export const DEFAULT_DEV_OPENCODE_MODEL = 'deepseek/deepseek-flash';
export const DEV_PREFLIGHT_MARKER = 'DEEPSEEK_PREFLIGHT_OK';

export function providerEnvName(provider) {
  return `${String(provider || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')}_API_KEY`;
}

/**
 * Resolve the executor provider/model and reject anything that is not DeepSeek.
 * The provider is derived from the explicit provider variable first, then from
 * the model id; it never silently falls back to another provider.
 */
export function resolveDevProviderSelection(input = {}) {
  const explicitProvider =
    typeof input.provider === 'string' ? input.provider.trim().toLowerCase() : '';
  const rawModel = typeof input.model === 'string' ? input.model.trim() : '';
  const model = rawModel || DEFAULT_DEV_OPENCODE_MODEL;
  const modelProvider = providerFromModel(model);
  const provider = explicitProvider || modelProvider || REQUIRED_DEV_PROVIDER;

  let reasonCode = null;
  let reason = null;
  if (provider !== REQUIRED_DEV_PROVIDER) {
    reasonCode = 'PROVIDER_NOT_DEEPSEEK';
    reason = `Executor provider '${provider}' is not allowed; only '${REQUIRED_DEV_PROVIDER}' may be used. No fallback provider (including OpenAI) is available.`;
  } else if (modelProvider !== REQUIRED_DEV_PROVIDER) {
    reasonCode = 'MODEL_NOT_DEEPSEEK';
    reason = `Executor model '${model}' does not belong to provider '${REQUIRED_DEV_PROVIDER}'. No fallback model is available.`;
  }

  return {
    provider,
    model,
    modelProvider,
    envName: providerEnvName(provider),
    preflightMarker: DEV_PREFLIGHT_MARKER,
    ok: reasonCode === null,
    reasonCode,
    reason,
  };
}

/**
 * Resolve how the executor authenticates. A stored OpenCode login is preferred
 * because it is the credential the operator verified with `opencode auth
 * login`; it is also the only credential available in a long-lived Codespace.
 * An environment credential is accepted only when the caller explicitly allows
 * it and the value is present. Missing or unreadable auth fails closed: there
 * is no provider or credential fallback.
 */
export function resolveExecutorAuth(input = {}) {
  const provider = String(input.provider || REQUIRED_DEV_PROVIDER)
    .trim()
    .toLowerCase();
  const envName = String(input.envName || providerEnvName(provider)).trim();
  const storedAuth = input.storedAuth === true;
  const allowProviderEnv = input.allowProviderEnv === true;
  const envKeyPresent =
    typeof input.envKey === 'string' ? input.envKey.trim().length > 0 : input.envKey === true;
  const authProbeOk = input.authProbeOk !== false;

  if (storedAuth) {
    return {
      ok: true,
      source: 'stored',
      provider,
      envName,
      reasonCode: null,
      reason: null,
    };
  }
  if (allowProviderEnv && envKeyPresent) {
    return {
      ok: true,
      source: 'environment',
      provider,
      envName,
      reasonCode: null,
      reason: null,
    };
  }
  if (!authProbeOk) {
    return {
      ok: false,
      source: 'unverified',
      provider,
      envName,
      reasonCode: 'PROVIDER_AUTH_UNVERIFIED',
      reason: `The OpenCode auth store could not be read; ${provider} authentication is unverified, not necessarily absent.`,
    };
  }
  return {
    ok: false,
    source: 'missing',
    provider,
    envName,
    reasonCode: 'PROVIDER_AUTH_MISSING',
    reason: allowProviderEnv
      ? `No stored ${provider} authentication was found and repository secret ${envName} is not set.`
      : `No stored ${provider} authentication was found. Run opencode auth login.`,
  };
}

/**
 * OpenCode `--format json` emits step_finish events with the provider-reported
 * cost and token counts. Only those events are trusted as actual usage.
 */
export function parseOpenCodeCost(output) {
  const result = {
    provider: null,
    model: null,
    inputTokens: null,
    outputTokens: null,
    reasoningTokens: null,
    cacheReadTokens: null,
    cacheWriteTokens: null,
    costUsd: null,
    steps: 0,
    provenance: 'unavailable:opencode-did-not-report-cost',
  };
  const text = String(output || '');
  if (!text) return result;

  let costSum = 0;
  let costSeen = false;
  let tokensSeen = false;
  const add = (current, value) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return current;
    return (current ?? 0) + value;
  };

  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) continue;
    let event;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }
    const type = String(event?.type || '')
      .toLowerCase()
      .replace(/-/g, '_');
    if (type !== 'step_finish') continue;
    const part = event.part && typeof event.part === 'object' ? event.part : event;
    result.steps += 1;

    if (typeof part.cost === 'number' && Number.isFinite(part.cost)) {
      costSeen = true;
      costSum += part.cost;
    }
    const tokens = part.tokens && typeof part.tokens === 'object' ? part.tokens : null;
    if (tokens) {
      tokensSeen = true;
      result.inputTokens = add(result.inputTokens, tokens.input);
      result.outputTokens = add(result.outputTokens, tokens.output);
      result.reasoningTokens = add(result.reasoningTokens, tokens.reasoning);
      if (tokens.cache && typeof tokens.cache === 'object') {
        result.cacheReadTokens = add(result.cacheReadTokens, tokens.cache.read);
        result.cacheWriteTokens = add(result.cacheWriteTokens, tokens.cache.write);
      }
    }
    if (!result.provider) {
      const provider =
        part.providerID || part.providerId || part.provider || event.providerID || event.provider;
      if (typeof provider === 'string' && provider.trim()) {
        result.provider = provider.trim().slice(0, 80);
      }
    }
    if (!result.model) {
      const model = part.modelID || part.modelId || part.model || event.modelID || event.model;
      if (typeof model === 'string' && model.trim()) {
        result.model = model.trim().slice(0, 120);
      }
    }
  }

  if (costSeen) {
    result.costUsd = Math.round(costSum * 1e9) / 1e9;
    result.provenance = 'opencode-step-finish';
  } else if (tokensSeen) {
    result.provenance = 'unavailable:opencode-did-not-report-cost';
  }
  return result;
}

function decodeReportEscapes(value) {
  let text = String(value || '');
  if (!text.includes('\n') && text.includes('\\n')) {
    text = text.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return text;
}

function isExecutorReportObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return [
    'summary',
    'changedFiles',
    'commands',
    'acceptanceCriteria',
    'warnings',
    'unverified',
  ].some((key) => Object.prototype.hasOwnProperty.call(value, key));
}

/**
 * Extract the last complete top-level JSON object from free-form output.
 * A small ring buffer keeps memory bounded even for a multi-megabyte log.
 */
function completeJsonObjects(text, limit = 20) {
  const objects = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      if (depth === 0) start = index;
      depth += 1;
      continue;
    }
    if (char === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        objects.push(text.slice(start, index + 1));
        if (objects.length > limit) objects.shift();
        start = -1;
      }
    }
  }
  return objects;
}

/**
 * The executor contract requires a fenced JSON report, but a model may emit it
 * as plain final text or inside an OpenCode event's text part. Accept all three
 * shapes while still requiring a report-shaped object; malformed or unrelated
 * JSON is never trusted.
 */
export function extractExecutorReport(output) {
  const raw = String(output || '');
  if (!raw) return null;
  const decoded = decodeReportEscapes(raw);
  const candidates = [];
  const addFenced = (text) => {
    const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/gi)];
    if (blocks.length > 0) candidates.push(blocks[blocks.length - 1][1]);
  };
  addFenced(raw);
  addFenced(decoded);

  const addText = (text) => {
    if (typeof text !== 'string' || !text.trim()) return;
    const normalized = decodeReportEscapes(text);
    addFenced(normalized);
    for (const object of completeJsonObjects(normalized).reverse()) {
      candidates.push(object);
    }
  };

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) continue;
    try {
      const event = JSON.parse(trimmed);
      const part = event?.part && typeof event.part === 'object' ? event.part : null;
      addText(event?.text);
      addText(event?.content);
      addText(event?.message);
      addText(part?.text);
      addText(part?.content);
      addText(part?.message);
    } catch {
      // Not an event line; the balanced-object scan below still sees it.
    }
  }
  for (const object of completeJsonObjects(decoded).reverse()) candidates.push(object);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(String(candidate).trim());
      if (isExecutorReportObject(parsed)) return parsed;
    } catch {
      // Try the next candidate; malformed blocks are not trusted.
    }
  }
  return null;
}

/**
 * Parse `opencode auth list`. Environment credentials are intentionally not
 * accepted: the worker requires a stored login so no provider secret has to be
 * forwarded through the process environment.
 *
 * The real 2.1.x output is tabular:
 *   DeepSeek  DeepSeek 3                  stored
 *   DeepSeek  DeepSeek                    environment
 * Only `stored` rows count. Take the first plain token (the provider column)
 * and ignore ANSI decoration so a colourised terminal cannot produce a false
 * "auth missing" result.
 */
export function parseStoredAuth(output, expectedProvider) {
  const text = String(output || '').replace(/\x1b\[[0-9;]*m/g, '');
  const providers = [];
  for (const line of text.split('\n')) {
    if (!/\bstored\b/i.test(line)) continue;
    const name = line
      .trim()
      .split(/\s+/)
      .map((token) => token.replace(/^[^\w.-]+|[^\w.-]+$/g, ''))
      .find((token) => /^[a-z0-9][a-z0-9._-]*$/i.test(token));
    if (name) providers.push(name.toLowerCase());
  }
  const unique = [...new Set(providers)];
  const wanted = String(expectedProvider || '')
    .trim()
    .toLowerCase();
  const matched = wanted
    ? unique.some((provider) => provider.includes(wanted) || wanted.includes(provider))
    : unique.length > 0;
  return {
    authenticated: matched,
    providers: unique,
  };
}

export function computeReadiness(input) {
  const minimumVersion = String(input.minimumVersion || '2.1.4');
  const versionOk = Boolean(
    input.opencodeAvailable && isVersionAtLeast(input.opencodeVersion, minimumVersion)
  );
  const opencodeOk = Boolean(input.opencodeAvailable && versionOk);
  const authOk = input.authenticated === true;
  // A failed probe is not proof that credentials are missing. Keep it distinct
  // so Admin reports a transient store read error instead of sending the owner
  // to re-check GitHub Secrets.
  const authProbeOk = input.authProbeOk !== false;
  const reasons = [];
  if (!input.configOk) reasons.push('Worker configuration is incomplete.');
  if (!input.apiOk) reasons.push('Pierrot worker API is unreachable.');
  if (!input.supabaseOk) reasons.push('Supabase is unreachable through the worker API.');
  if (!input.opencodeAvailable) reasons.push('OpenCode CLI is missing.');
  else if (!versionOk) {
    reasons.push(
      `OpenCode ${input.opencodeVersion || 'unknown'} is older than the required ${minimumVersion}.`
    );
  }
  if (!authOk) {
    reasons.push(
      authProbeOk
        ? `No stored ${input.provider || 'provider'} authentication was found (run opencode auth login).`
        : `The OpenCode auth store could not be read (${input.authProbeError || 'probe failed'}); authentication is unverified, not necessarily absent. This is not a GitHub Secrets check.`
    );
  }
  return {
    ready: reasons.length === 0,
    configOk: Boolean(input.configOk),
    apiOk: Boolean(input.apiOk),
    supabaseOk: Boolean(input.supabaseOk),
    opencodeOk,
    versionOk,
    authOk,
    authProbeOk,
    minimumVersion,
    provider: input.provider || null,
    reasons,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * Automatic commits must use the Codespace's configured GitHub identity when
 * it exists. A made-up address breaks Codespaces GPG signing with
 * "403 Author is invalid". The fallback is the repository owner's verified
 * GitHub noreply address, not an invented mailbox.
 */
export const DEFAULT_WORKER_GIT_NAME = 'Anton Merkurov';
export const DEFAULT_WORKER_GIT_EMAIL = '97518066+merkurov1@users.noreply.github.com';

export function resolveGitIdentity(input = {}) {
  const clean = (value) => (typeof value === 'string' ? value.trim() : '');
  const name =
    clean(input.configuredName) ||
    clean(input.envName) ||
    clean(input.fallbackName) ||
    DEFAULT_WORKER_GIT_NAME;
  const email =
    clean(input.configuredEmail) ||
    clean(input.envEmail) ||
    clean(input.fallbackEmail) ||
    DEFAULT_WORKER_GIT_EMAIL;
  return {
    name: name.slice(0, 120),
    email: email.slice(0, 200),
  };
}

/** Automatic pushes are only allowed to per-attempt branches. */
export function isAllowedWorkerBranch(branch, options = {}) {
  const value = String(branch || '').trim();
  if (!value || value === 'main' || value === 'master') return false;
  if (options.allowIntegration === true && value === INCREMENTAL_INTEGRATION_BRANCH) return true;
  return /^pierrot\/dev\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/\d+$/i.test(
    value
  );
}

/**
 * GitHub's GPG signing helper legitimately rewrites the committer to
 * `GitHub <noreply@github.com>` while keeping the requested author. Requiring
 * the committer to equal the author therefore rejected valid signed commits.
 * The author must always match the configured identity; the committer may be
 * either that identity or GitHub's signing service.
 */
export function checkCommitIdentity(input) {
  const expectedName = String(input?.expectedName || '').trim();
  const expectedEmail = String(input?.expectedEmail || '').trim();
  const authorName = String(input?.authorName || '').trim();
  const authorEmail = String(input?.authorEmail || '').trim();
  const committerName = String(input?.committerName || '').trim();
  const committerEmail = String(input?.committerEmail || '').trim();
  const authorOk =
    Boolean(expectedName) &&
    Boolean(expectedEmail) &&
    authorName === expectedName &&
    authorEmail === expectedEmail;
  const committerIsExpected = committerName === expectedName && committerEmail === expectedEmail;
  const committerIsGitHubSigner =
    /^github$/i.test(committerName) && /^noreply@github\.com$/i.test(committerEmail);
  return {
    authorOk,
    committerOk: committerIsExpected || committerIsGitHubSigner,
    committerIsGitHubSigner,
  };
}

/**
 * A process is an orphaned executor when it still runs inside a per-attempt
 * worktree after the owning attempt has been released. The worker itself runs
 * from the primary repository checkout, so only worktree cwds are considered.
 * This is intentionally limited to known executor/test commands: it must not
 * kill an unrelated process that merely happens to keep a worktree as cwd.
 */
export function isOrphanExecutorProcess(entry, workRoot) {
  const cwd = String(entry?.cwd || '');
  const cmdline = String(entry?.cmdline || '');
  const root = String(workRoot || '').replace(/\/+$/, '');
  if (!root || !cwd.startsWith(`${root}/`)) return false;
  if (/\bopencode(?:\.exe)?\b/i.test(cmdline)) return true;
  return /\b(?:jest|vitest|playwright|next-build|next-server|next\s+build|tsc)\b/i.test(cmdline);
}

/**
 * Commit signing policy.
 *
 * Codespaces keep the strict rule: every automatic commit must be GPG signed.
 * An ephemeral GitHub Actions runner has no `gh-gpgsign` helper and must opt in
 * explicitly before an unsigned commit is allowed. With neither a signing key
 * nor the explicit override the runner refuses to push, so an unsigned commit
 * is never produced silently.
 */
export function resolveCommitPolicy(input = {}) {
  if (input.hasSigningKey === true) return 'gpg';
  if (input.actionsMode === true) return input.allowUnsigned === true ? 'unsigned' : 'refuse';
  return 'gpg';
}

/** Unique execution id for one runner. The attempt UUID remains the lock id. */
export function buildExecutionId(input = {}) {
  const clean = (value) => (typeof value === 'string' ? value.trim() : '');
  const runId = clean(input.runId);
  const runAttempt = clean(input.runAttempt) || '1';
  if (runId) return `gha:${runId}:${runAttempt}`.slice(0, 160);
  const fallback = clean(input.fallback);
  return (fallback || `local:${Date.now()}`).slice(0, 160);
}

/**
 * Bounded, explicit exit codes for the single-shot Actions executor.
 * GitHub treats every non-zero code as a failed job; the distinction is for
 * the runbook and for the runner's own summary, not for automatic retries.
 *
 * `noTask` is deliberately `0`: losing a claim to another runner, a paused
 * queue, or a task that is no longer queued is an idempotent no-op, not a
 * workflow failure. The explicit outcome is recorded in Supabase and in the
 * runner's outcome file instead of being inferred from a non-zero exit code.
 */
export const ACTIONS_EXIT = Object.freeze({
  success: 0,
  permanent: 2,
  noTask: 0,
  executionFailed: 4,
});

export function actionsExitCode(input = {}) {
  if (input.ok === true) return ACTIONS_EXIT.success;
  if (input.permanent === true) return ACTIONS_EXIT.permanent;
  if (input.claimed === false) return ACTIONS_EXIT.noTask;
  return ACTIONS_EXIT.executionFailed;
}

/**
 * Classify a claim response for the workflow exit code.
 *
 * A lost/duplicate claim is an idempotent no-op and must finish successfully.
 * Only a claim that failed for a reason we cannot treat as "no work" (for
 * example this runner was not claimable at all) stays a permanent failure.
 * Actual RPC/transport failures are thrown by the API client before this
 * helper is called and therefore remain execution failures.
 */
export function classifyClaimOutcome(input = {}) {
  if (input.claimed === true) {
    return {
      outcome: 'claimed',
      exitCode: null,
      idempotent: false,
      reasonCode: null,
      reason: '',
    };
  }
  const failure = input.failure && typeof input.failure === 'object' ? input.failure : {};
  const reasonCode = String(failure.code || 'CLAIM_UNAVAILABLE').slice(0, 80);
  const idempotent = failure.idempotent !== false;
  const fallback = input.taskId
    ? `Task ${input.taskId} was not claimable (already active, not queued, paused, or another runner won the claim).`
    : 'No queued task was claimable (queue empty, paused, or another runner won the claim).';
  return {
    outcome: idempotent ? 'no_op' : 'failed',
    exitCode: idempotent ? ACTIONS_EXIT.noTask : ACTIONS_EXIT.permanent,
    idempotent,
    reasonCode,
    reason: String(failure.reason || fallback).slice(0, 800),
  };
}

/**
 * The cleanup step must only release the attempt this workflow run recorded.
 * A stale/shared file, a missing owner, or another runner's attempt must be
 * left completely untouched; the database also enforces the same ownership
 * check, but refusing locally avoids even a rejected release call.
 */
export function activeAttemptOwnership(record, workerId) {
  const expected = String(workerId || '').trim();
  const attemptId = String(record?.attemptId || '').trim();
  const recordedWorker = String(record?.workerId || '').trim();
  if (!attemptId) return { owned: false, reason: 'missing_attempt_id' };
  if (!expected) return { owned: false, reason: 'missing_worker_id' };
  if (!recordedWorker) return { owned: false, reason: 'missing_recorded_owner' };
  if (recordedWorker !== expected) return { owned: false, reason: 'other_worker' };
  return { owned: true, reason: null };
}

/** A claim may only execute the task that was explicitly requested. */
export function isClaimForRequestedTask(claim, requestedTaskId) {
  const requested = String(requestedTaskId || '')
    .trim()
    .toLowerCase();
  if (!requested) return true;
  const actual = String(claim?.task?.id || '')
    .trim()
    .toLowerCase();
  return actual === requested;
}

/**
 * Actions execution must happen on a GitHub-hosted ephemeral runner. A
 * Codespace would silently bill compute to Codespaces and is not an acceptable
 * fallback for the Dev pipeline.
 */
export function assertHostedActionsRunner(env = process.env) {
  const environment = String(env.RUNNER_ENVIRONMENT || '')
    .trim()
    .toLowerCase();
  const name = String(env.RUNNER_NAME || '').trim();
  const codespace = String(env.CODESPACE_NAME || '').trim();

  if (environment !== 'github-hosted') {
    return {
      ok: false,
      reason: `RUNNER_ENVIRONMENT=${environment || 'missing'}; expected github-hosted`,
      runnerName: name || null,
    };
  }

  if (codespace) {
    return {
      ok: false,
      reason: `CODESPACE_NAME is set (${codespace}); refusing to run Actions execution in a Codespace`,
      runnerName: name || null,
    };
  }

  if (/codespace/i.test(name)) {
    return {
      ok: false,
      reason: `RUNNER_NAME looks like a Codespace (${name})`,
      runnerName: name,
    };
  }

  return { ok: true, reason: null, runnerName: name || null };
}

/** Stable boot phases surfaced through the worker API and Admin. */
export const BOOT_PHASES = Object.freeze([
  'starting',
  'checking_config',
  'checking_opencode',
  'checking_auth',
  'checking_provider',
  'connecting_api',
  'api_connected',
  'registering',
  'registered',
  'ready',
  'failed',
  'stopping',
]);
