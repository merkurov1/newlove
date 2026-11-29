#!/usr/bin/env node
/**
 * Owner-triggered Pierrot release control.
 *
 * This script never deploys. It serializes the release through the worker API,
 * verifies the exact integration commit is unchanged after the full test/build
 * stage, and fast-forwards `main`. The existing Vercel Git integration performs
 * the actual production deployment for `main`.
 *
 * Subcommands:
 *   preflight  acquire the release lock and record the exact target
 *   promote    verify the target, fast-forward main, record success
 *   fail       stop the release and record the failing stage/recovery path
 *   status     read-only release readiness
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const RELEASE_CONTEXT_FILE =
  process.env.PIERROT_RELEASE_CONTEXT || 'pierrot-release-context.json';

export const RELEASE_STAGES = [
  'preflight',
  'verify',
  'build',
  'promote',
  'verify-production',
  'done',
  'failed',
];

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function releaseWorkerId(env = process.env) {
  const fromEnv = clean(env.PIERROT_RELEASE_WORKER_ID);
  if (fromEnv) return fromEnv.slice(0, 120);
  const runId = clean(env.GITHUB_RUN_ID) || String(Date.now());
  const attempt = clean(env.GITHUB_RUN_ATTEMPT) || '1';
  return `release:gha:${runId}:${attempt}`.slice(0, 120);
}

export function normalizeStage(value) {
  const stage = clean(value).toLowerCase();
  return RELEASE_STAGES.includes(stage) && stage !== 'done' && stage !== 'failed'
    ? stage
    : 'failed';
}

export function apiBase(env = process.env) {
  return (clean(env.PIERROT_DEV_API_URL) || 'https://www.merkurov.love').replace(/\/+$/, '');
}

export function contextPath(env = process.env) {
  return path.resolve(clean(env.PIERROT_RELEASE_CONTEXT) || RELEASE_CONTEXT_FILE);
}

function readContext(env = process.env) {
  const file = contextPath(env);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function writeContext(context, env = process.env) {
  fs.writeFileSync(contextPath(env), JSON.stringify(context, null, 2), 'utf8');
}

function writeOutput(name, value) {
  const file = clean(process.env.GITHUB_OUTPUT);
  if (!file) return;
  fs.appendFileSync(file, `${name}=${String(value)}\n`, 'utf8');
}

async function callWorker(action, payload = {}) {
  const token = clean(process.env.PIERROT_DEV_WORKER_TOKEN);
  if (token.length < 32) {
    throw new Error(
      'PIERROT_DEV_WORKER_TOKEN is missing or shorter than 32 characters; the release cannot authenticate.'
    );
  }
  const response = await fetch(`${apiBase()}/api/internal/pierrot/dev/worker`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-pierrot-worker-token': token,
      'User-Agent': 'pierrot-release-control/1',
    },
    body: JSON.stringify({
      action,
      workerId: releaseWorkerId(),
      ...payload,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: text.slice(0, 300) };
  }
  if (!response.ok) {
    const error = new Error(body.error || `Release API returned ${response.status}`);
    error.status = response.status;
    error.code = body.code || null;
    error.body = body;
    throw error;
  }
  return body;
}

function git(args, options = {}) {
  const result = spawnSync('git', args, {
    cwd: options.cwd || process.cwd(),
    encoding: 'utf8',
    timeout: options.timeoutMs || 120_000,
  });
  return {
    code: result.status ?? 1,
    stdout: String(result.stdout || ''),
    stderr: String(result.stderr || ''),
  };
}

async function preflight() {
  const status = await callWorker('release_status');
  if (status.release?.canRelease !== true) {
    const blockers = Array.isArray(status.release?.blockers)
      ? status.release.blockers.join('; ')
      : 'Release status did not report readiness.';
    throw Object.assign(new Error(`Release preflight refused: ${blockers}`), {
      code: 'RELEASE_PREFLIGHT_REFUSED',
    });
  }
  const started = await callWorker('release_begin', {
    source: `workflow:${clean(process.env.GITHUB_REPOSITORY) || 'newlove'}`,
    runUrl:
      clean(process.env.GITHUB_SERVER_URL) && clean(process.env.GITHUB_REPOSITORY)
        ? `${clean(process.env.GITHUB_SERVER_URL)}/${clean(process.env.GITHUB_REPOSITORY)}/actions/runs/${
            clean(process.env.GITHUB_RUN_ID) || 'unknown'
          }`
        : null,
    runner: clean(process.env.RUNNER_NAME) || null,
  });
  const release = started.release;
  writeContext({
    releaseId: release.id,
    integrationBranch: release.integrationBranch,
    expectedSha: release.targetSha,
    mainHead: release.mainHead,
    commitRange: release.commitRange,
    startedAt: release.startedAt,
  });
  writeOutput('release_id', release.id);
  writeOutput('integration_branch', release.integrationBranch);
  writeOutput('expected_sha', release.targetSha);
  console.log(
    JSON.stringify(
      {
        ok: true,
        releaseId: release.id,
        integrationBranch: release.integrationBranch,
        expectedSha: release.targetSha,
        mainHead: release.mainHead,
        commitRange: release.commitRange,
      },
      null,
      2
    )
  );
}

async function promote() {
  const context = readContext();
  if (!context?.releaseId || !context?.expectedSha) {
    throw new Error('No release context. Run the preflight step first.');
  }
  const verified = await callWorker('release_verify', {
    releaseId: context.releaseId,
    expectedSha: context.expectedSha,
  });
  const expected = verified.release?.targetSha || context.expectedSha;
  const branch = verified.release?.integrationBranch || 'pierrot/dev/integration';

  const fetch = git([
    'fetch',
    '--prune',
    'origin',
    `+refs/heads/${branch}:refs/remotes/origin/${branch}`,
  ]);
  if (fetch.code !== 0) {
    throw new Error(`git fetch failed: ${fetch.stderr.slice(-500)}`);
  }
  const remoteHead = git(['rev-parse', `origin/${branch}`]);
  if (remoteHead.code !== 0 || remoteHead.stdout.trim().toLowerCase() !== expected.toLowerCase()) {
    throw new Error(
      `Integration head moved: expected ${expected}, observed ${remoteHead.stdout.trim() || 'unknown'}. Nothing was promoted.`
    );
  }

  const main = git(['rev-parse', 'origin/main']);
  if (main.code !== 0) throw new Error('Unable to read origin/main.');
  const ancestor = git(['merge-base', '--is-ancestor', main.stdout.trim(), expected]);
  if (ancestor.code !== 0) {
    throw new Error(
      `Refusing non-fast-forward release: origin/main ${main.stdout
        .trim()
        .slice(0, 7)} is not an ancestor of ${expected.slice(0, 7)}.`
    );
  }

  const push = git(['push', 'origin', `${expected}:refs/heads/main`], { timeoutMs: 180_000 });
  if (push.code !== 0) {
    throw new Error(`git push main failed: ${push.stderr.slice(-800)}`);
  }

  const remoteMain = git(['ls-remote', 'origin', 'refs/heads/main']);
  const promotedSha = remoteMain.stdout.split(/\s+/)[0] || '';
  if (remoteMain.code !== 0 || promotedSha.toLowerCase() !== expected.toLowerCase()) {
    throw new Error(
      `Promotion verification failed: origin/main is ${
        promotedSha || 'unknown'
      }, expected ${expected}.`
    );
  }

  const completed = await callWorker('release_complete', {
    releaseId: context.releaseId,
    promotedSha,
    mainHead: promotedSha,
  });
  console.log(
    JSON.stringify(
      {
        ok: true,
        releaseId: context.releaseId,
        promotedSha,
        release: completed.release,
      },
      null,
      2
    )
  );
}

async function fail() {
  const context = readContext();
  if (!context?.releaseId) {
    console.error('No release context; nothing to mark failed.');
    return;
  }
  const stage = normalizeStage(process.env.RELEASE_FAILURE_STAGE);
  const reason = clean(process.env.RELEASE_FAILURE_REASON) || `Release failed at stage ${stage}.`;
  await callWorker('release_fail', {
    releaseId: context.releaseId,
    stage,
    reason: reason.slice(0, 4000),
    runUrl:
      clean(process.env.GITHUB_SERVER_URL) && clean(process.env.GITHUB_REPOSITORY)
        ? `${clean(process.env.GITHUB_SERVER_URL)}/${clean(process.env.GITHUB_REPOSITORY)}/actions/runs/${
            clean(process.env.GITHUB_RUN_ID) || 'unknown'
          }`
        : null,
  });
  console.error(`Release ${context.releaseId} marked failed at ${stage}: ${reason.slice(0, 500)}`);
}

async function status() {
  const result = await callWorker('release_status');
  console.log(JSON.stringify(result.release || result, null, 2));
}

async function main() {
  const command = process.argv[2];
  if (command === 'preflight') return preflight();
  if (command === 'promote') return promote();
  if (command === 'fail') return fail();
  if (command === 'status') return status();
  console.error('Usage: release-control.mjs <preflight|promote|fail|status>');
  process.exitCode = 2;
}

const invokedDirectly =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  main().catch(async (error) => {
    console.error(
      JSON.stringify(
        {
          ok: false,
          code: error?.code || 'RELEASE_CONTROL_FAILED',
          message: String(error?.message || error).slice(0, 1500),
        },
        null,
        2
      )
    );
    process.exitCode = 1;
  });
}
