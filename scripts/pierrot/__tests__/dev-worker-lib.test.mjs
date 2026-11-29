import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOT_PHASES,
  checkCommitIdentity,
  computeReadiness,
  extractExecutorReport,
  extractOpenCodeDiagnostics,
  isAllowedWorkerBranch,
  isOpenCodeSuccess,
  isOrphanExecutorProcess,
  isVersionAtLeast,
  parseOpenCodeCost,
  parseStoredAuth,
  providerFromModel,
  redactSecrets,
  resolveGitIdentity,
  sanitizeJsonValue,
} from '../dev-worker-lib.mjs';

test('requires OpenCode 2.1.4 or newer', () => {
  assert.equal(isVersionAtLeast('opencode v2.1.4', '2.1.4'), true);
  assert.equal(isVersionAtLeast('2.1.3', '2.1.4'), false);
  assert.equal(isVersionAtLeast('2.10.0', '2.9.9'), true);
  assert.equal(isVersionAtLeast('unknown', '2.1.4'), false);
});

test('parses only stored provider authentication', () => {
  const output = [
    'DeepSeek        DeepSeek 2                  stored',
    'DeepSeek        DEEPSEEK_API_KEY            environment',
    'GitHub Copilot  GITHUB_TOKEN                environment',
  ].join('\n');
  assert.deepEqual(parseStoredAuth(output, 'deepseek'), {
    authenticated: true,
    providers: ['deepseek'],
  });
  assert.equal(parseStoredAuth(output, 'openai').authenticated, false);
});

test('parses the real auth list format even with ANSI colour and duplicates', () => {
  const output = [
    '\u001b[32mDeepSeek\u001b[0m  DeepSeek 3                  stored',
    '\u001b[32mDeepSeek\u001b[0m  DeepSeek 2                  stored',
    '\u001b[32mDeepSeek\u001b[0m  DeepSeek                    stored',
    'GitHub Copilot  GITHUB_TOKEN                environment',
  ].join('\r\n');
  assert.deepEqual(parseStoredAuth(output, 'deepseek'), {
    authenticated: true,
    providers: ['deepseek'],
  });
});

test('a failed auth probe is reported as unverified, not as missing credentials', () => {
  const readiness = computeReadiness({
    configOk: true,
    apiOk: true,
    supabaseOk: true,
    opencodeAvailable: true,
    opencodeVersion: '2.1.4',
    minimumVersion: '2.1.4',
    authenticated: false,
    authProbeOk: false,
    authProbeError: 'timeout',
    provider: 'deepseek',
  });
  assert.equal(readiness.ready, false);
  assert.equal(readiness.authOk, false);
  assert.equal(readiness.authProbeOk, false);
  const reasons = readiness.reasons.join(' ');
  assert.match(reasons, /auth store could not be read \(timeout\)/i);
  assert.doesNotMatch(reasons, /No stored deepseek authentication was found/i);
});

test('readiness fails closed and reports the actual reason', () => {
  const readiness = computeReadiness({
    configOk: true,
    apiOk: true,
    supabaseOk: true,
    opencodeAvailable: true,
    opencodeVersion: '2.1.3',
    minimumVersion: '2.1.4',
    authenticated: false,
    provider: 'deepseek',
  });
  assert.equal(readiness.ready, false);
  assert.equal(readiness.versionOk, false);
  assert.equal(readiness.authOk, false);
  assert.match(readiness.reasons.join(' '), /older than the required 2\.1\.4/);
  assert.match(readiness.reasons.join(' '), /stored deepseek authentication/i);
});

test('parses actual OpenCode step_finish cost and tokens', () => {
  const output = [
    JSON.stringify({
      type: 'step_finish',
      part: {
        cost: 0.0015,
        tokens: { input: 100, output: 50, reasoning: 10, cache: { read: 20, write: 5 } },
        providerID: 'deepseek',
        modelID: 'deepseek-flash',
      },
    }),
    JSON.stringify({
      type: 'step_finish',
      part: {
        cost: 0.0005,
        tokens: { input: 10, output: 5, reasoning: 1, cache: { read: 0, write: 0 } },
      },
    }),
    'not json',
  ].join('\n');
  const usage = parseOpenCodeCost(output);
  assert.equal(usage.steps, 2);
  assert.equal(usage.costUsd, 0.002);
  assert.equal(usage.inputTokens, 110);
  assert.equal(usage.outputTokens, 55);
  assert.equal(usage.reasoningTokens, 11);
  assert.equal(usage.cacheReadTokens, 20);
  assert.equal(usage.provider, 'deepseek');
  assert.equal(usage.model, 'deepseek-flash');
});

test('extracts a report from a fenced block, plain final JSON or event text', () => {
  const report = {
    summary: 'done',
    changedFiles: ['lib/a.ts'],
    commands: [{ name: 'pnpm typecheck', status: 'passed' }],
    acceptanceCriteria: [{ criterion: 'works', status: 'satisfied', evidence: 'test' }],
  };
  const fenced = `narrative\n\`\`\`json\n${JSON.stringify(report)}\n\`\`\``;
  assert.equal(extractExecutorReport(fenced).summary, 'done');

  const plain = `narrative\n${JSON.stringify(report)}`;
  assert.equal(extractExecutorReport(plain).summary, 'done');

  const event = JSON.stringify({ type: 'text', part: { text: JSON.stringify(report) } });
  assert.equal(extractExecutorReport(event).summary, 'done');
});

test('does not mistake unrelated JSON for the executor report', () => {
  assert.equal(extractExecutorReport('{"name":"package","version":"1.0.0"}'), null);
  assert.equal(extractExecutorReport('no report here'), null);
});

test('does not invent a zero cost when OpenCode reports no cost', () => {
  const usage = parseOpenCodeCost(
    JSON.stringify({ type: 'step_finish', part: { tokens: { input: 1, output: 2 } } })
  );
  assert.equal(usage.steps, 1);
  assert.equal(usage.costUsd, null);
  assert.equal(usage.provenance, 'unavailable:opencode-did-not-report-cost');
});

test('derives the provider from the configured model', () => {
  assert.equal(providerFromModel('deepseek/deepseek-flash'), 'deepseek');
  assert.equal(providerFromModel('deepseek-flash'), null);
});

test('uses the configured GitHub identity for automatic commits', () => {
  assert.deepEqual(
    resolveGitIdentity({
      configuredName: 'Anton Merkurov',
      configuredEmail: '97518066+merkurov1@users.noreply.github.com',
    }),
    {
      name: 'Anton Merkurov',
      email: '97518066+merkurov1@users.noreply.github.com',
    }
  );
  const fallback = resolveGitIdentity({ configuredName: '', configuredEmail: '' });
  assert.equal(fallback.name, 'Anton Merkurov');
  assert.equal(fallback.email, '97518066+merkurov1@users.noreply.github.com');
});

test('accepts GitHub as the committer only for signed helper commits', () => {
  const expected = {
    expectedName: 'Anton Merkurov',
    expectedEmail: '97518066+merkurov1@users.noreply.github.com',
  };
  const githubCommitter = checkCommitIdentity({
    ...expected,
    authorName: expected.expectedName,
    authorEmail: expected.expectedEmail,
    committerName: 'GitHub',
    committerEmail: 'noreply@github.com',
  });
  assert.equal(githubCommitter.authorOk, true);
  assert.equal(githubCommitter.committerOk, true);
  assert.equal(githubCommitter.committerIsGitHubSigner, true);

  const sameCommitter = checkCommitIdentity({
    ...expected,
    authorName: expected.expectedName,
    authorEmail: expected.expectedEmail,
    committerName: expected.expectedName,
    committerEmail: expected.expectedEmail,
  });
  assert.equal(sameCommitter.committerOk, true);

  const wrongAuthor = checkCommitIdentity({
    ...expected,
    authorName: 'Someone Else',
    authorEmail: expected.expectedEmail,
    committerName: 'GitHub',
    committerEmail: 'noreply@github.com',
  });
  assert.equal(wrongAuthor.authorOk, false);
  assert.equal(wrongAuthor.committerOk, true);

  const wrongCommitter = checkCommitIdentity({
    ...expected,
    authorName: expected.expectedName,
    authorEmail: expected.expectedEmail,
    committerName: 'Someone Else',
    committerEmail: 'noreply@example.com',
  });
  assert.equal(wrongCommitter.committerOk, false);
});

test('automatic pushes are restricted to attempt branches', () => {
  assert.equal(isAllowedWorkerBranch('pierrot/dev/11111111-1111-4111-8111-111111111111/1'), true);
  assert.equal(isAllowedWorkerBranch('main'), false);
  assert.equal(isAllowedWorkerBranch('pierrot/dev/task/1'), false);
  assert.equal(isAllowedWorkerBranch('feature/x'), false);
});

test('detects orphaned executors left inside attempt worktrees', () => {
  const root = '/home/vscode/.pierrot-dev-work/work';
  assert.equal(
    isOrphanExecutorProcess(
      {
        cwd: `${root}/11111111-1111-4111-8111-111111111111/2`,
        cmdline: 'node /usr/local/bin/opencode run --standalone',
      },
      root
    ),
    true
  );
  assert.equal(
    isOrphanExecutorProcess(
      { cwd: `${root}/11111111-1111-4111-8111-111111111111/2`, cmdline: 'node jest --runInBand' },
      root
    ),
    true
  );
  assert.equal(
    isOrphanExecutorProcess(
      {
        cwd: `${root}/11111111-1111-4111-8111-111111111111/2`,
        cmdline: 'next-build (v16.4.6)',
      },
      root
    ),
    true
  );
  assert.equal(
    isOrphanExecutorProcess(
      {
        cwd: `${root}/11111111-1111-4111-8111-111111111111/2`,
        cmdline: 'next-server (v16.4.6)',
      },
      root
    ),
    true
  );
  assert.equal(
    isOrphanExecutorProcess(
      { cwd: '/workspaces/newlove', cmdline: 'node /usr/local/bin/opencode serve --service' },
      root
    ),
    false
  );
  assert.equal(
    isOrphanExecutorProcess(
      { cwd: `${root}/11111111-1111-4111-8111-111111111111/2`, cmdline: 'vim notes.md' },
      root
    ),
    false
  );
  assert.equal(isOrphanExecutorProcess({ cwd: '', cmdline: 'opencode' }, root), false);
});

test('boot telemetry exposes a closed set of phases', () => {
  for (const phase of [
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
  ]) {
    assert.equal(BOOT_PHASES.includes(phase), true);
  }
});

test('a non-zero OpenCode exit is never reported as success', () => {
  assert.equal(isOpenCodeSuccess({ code: 0, timedOut: false, cancelled: false }), true);
  assert.equal(isOpenCodeSuccess({ code: 1 }), false);
  assert.equal(isOpenCodeSuccess({ code: 0, timedOut: true }), false);
  assert.equal(isOpenCodeSuccess({ code: 0, cancelled: true }), false);
  assert.equal(isOpenCodeSuccess(null), false);
});

test('retains stderr and machine-readable tool failures for a non-zero exit', () => {
  const stdout = [
    JSON.stringify({
      type: 'tool_use',
      part: {
        type: 'tool',
        tool: 'bash',
        state: {
          status: 'error',
          input: { command: 'pnpm exec jest lib/example.test.ts' },
          error: 'Command failed with exit code 1',
          output: 'Expected true but received false',
        },
      },
    }),
    JSON.stringify({
      type: 'error',
      error: { name: 'AI_APICallError', message: 'context length exceeded' },
    }),
  ].join('\n');
  const diagnostics = extractOpenCodeDiagnostics({
    stdout,
    stderr: 'Error: tool execution failed\nstack line\n',
    code: 1,
  });

  assert.equal(diagnostics.success, false);
  assert.equal(diagnostics.exitCode, 1);
  assert.equal(diagnostics.cause.code, 'OPENCODE_ERROR_EVENT');
  assert.match(diagnostics.cause.summary, /AI_APICallError/);
  assert.match(diagnostics.cause.summary, /context length exceeded/);
  assert.equal(diagnostics.toolFailures.length, 1);
  assert.equal(diagnostics.toolFailures[0].tool, 'bash');
  assert.equal(diagnostics.toolFailures[0].command, 'pnpm exec jest lib/example.test.ts');
  assert.match(diagnostics.toolFailures[0].message, /exit code 1/);
  assert.match(diagnostics.stderrTail, /tool execution failed/);
  assert.equal(diagnostics.stdoutTail.includes('context length exceeded'), true);
});

test('extracts tool failure details when the event has no top-level error', () => {
  const diagnostics = extractOpenCodeDiagnostics({
    stdout: JSON.stringify({
      type: 'tool_result',
      part: {
        type: 'tool_result',
        tool: 'edit',
        state: { status: 'error', error: 'Permission denied' },
      },
    }),
    stderr: '',
    code: 1,
  });

  assert.equal(diagnostics.success, false);
  assert.equal(diagnostics.cause.code, 'OPENCODE_TOOL_FAILURE');
  assert.match(diagnostics.cause.summary, /edit/);
  assert.match(diagnostics.cause.summary, /Permission denied/);
});

test('extracts a provider error nested in an OpenCode event', () => {
  const diagnostics = extractOpenCodeDiagnostics({
    stdout: JSON.stringify({
      type: 'session.error',
      error: { name: 'AI_APICallError', data: { message: 'model is overloaded' } },
    }),
    stderr: '',
    code: 1,
  });

  assert.equal(diagnostics.cause.code, 'OPENCODE_ERROR_EVENT');
  assert.match(diagnostics.cause.summary, /AI_APICallError/);
  assert.match(diagnostics.cause.summary, /model is overloaded/);
});

test('keeps a plain stderr fatal error without inventing a cause', () => {
  const diagnostics = extractOpenCodeDiagnostics({
    stdout: '',
    stderr: 'fatal: unable to open database\nsome context\n',
    code: 1,
  });

  assert.equal(diagnostics.cause.code, 'OPENCODE_STDERR_ERROR');
  assert.match(diagnostics.cause.summary, /unable to open database/);
  assert.match(diagnostics.stderrTail, /fatal:/);
});

test('diagnostics redact environment secrets and credential-shaped text', () => {
  const secret = 'deepseek-test-secret-value-0123456789';
  const diagnostics = extractOpenCodeDiagnostics({
    stdout: JSON.stringify({
      type: 'error',
      error: {
        name: 'ProviderError',
        message: `Request failed with ${secret} and sk-abcdefghijklmnopqrstuv`,
      },
    }),
    stderr: `Authorization: Bearer ${secret}\nbot123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ\n`,
    code: 1,
    secrets: [secret],
  });
  const serialized = JSON.stringify(diagnostics);
  assert.doesNotMatch(serialized, new RegExp(secret));
  assert.doesNotMatch(serialized, /sk-abcdefghijklmnopqrstuv/);
  assert.doesNotMatch(serialized, /bot123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ/);
  assert.match(serialized, /redacted/);
});

test('diagnostics are bounded even for very large output', () => {
  const diagnostics = extractOpenCodeDiagnostics({
    stdout: 'x'.repeat(200_000),
    stderr: 'e'.repeat(200_000),
    code: 1,
  });
  assert.ok(diagnostics.stdoutTail.length <= 1500);
  assert.ok(diagnostics.stderrTail.length <= 4000);
});

test('redactSecrets leaves ordinary diagnostic text intact', () => {
  assert.equal(redactSecrets('OpenCode exited with code 1'), 'OpenCode exited with code 1');
  assert.match(redactSecrets('api_key=supersecretvalue'), /\[redacted\]/);
});

test('sanitizeJsonValue redacts nested payloads without changing their shape', () => {
  const secret = 'deepseek-nested-secret-0123456789';
  const payload = {
    errorCode: 'PUSH_FAILED',
    errorMessage: `git push failed for https://x-access-token:${secret}@github.com/o/r.git`,
    nested: {
      headers: [{ authorization: `Bearer ${secret}` }],
      files: ['a.ts', 'b.ts'],
      count: 2,
      ok: false,
      missing: null,
    },
  };
  const safe = sanitizeJsonValue(payload, [secret]);
  const serialized = JSON.stringify(safe);
  assert.doesNotMatch(serialized, new RegExp(secret));
  assert.match(serialized, /redacted/);
  assert.deepEqual(safe.nested.files, ['a.ts', 'b.ts']);
  assert.equal(safe.nested.count, 2);
  assert.equal(safe.nested.ok, false);
  assert.equal(safe.nested.missing, null);
  assert.equal(safe.errorCode, 'PUSH_FAILED');
});

test('sanitizeJsonValue fails closed for values that cannot be serialized', () => {
  const circular = { value: 'safe' };
  circular.self = circular;
  assert.equal(sanitizeJsonValue(circular), null);
  assert.equal(sanitizeJsonValue(undefined), null);
});
