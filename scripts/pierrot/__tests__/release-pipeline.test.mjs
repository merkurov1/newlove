import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  INCREMENTAL_INTEGRATION_BRANCH,
  baselineBlocksIncrementalCommit,
  evaluateIncrementalBaseline,
  isAllowedWorkerBranch,
  isIncrementalTask,
} from '../dev-worker-lib.mjs';
import { normalizeStage, releaseWorkerId } from '../release-control.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

test('incremental tasks use one integration branch and legacy tasks do not', () => {
  assert.equal(isIncrementalTask({ id: 'task', executionMode: 'incremental' }), true);
  assert.equal(
    isIncrementalTask({ id: 'bb0af8a7-2930-4870-a7cf-cc7f6f855826', executionMode: 'incremental' }),
    false,
    'the running Temple redesign stays legacy even if a row was bulk-updated'
  );
  assert.equal(isIncrementalTask({ id: 'task', executionMode: 'legacy' }), false);
  assert.equal(
    isAllowedWorkerBranch(INCREMENTAL_INTEGRATION_BRANCH, { allowIntegration: true }),
    true
  );
  assert.equal(isAllowedWorkerBranch(INCREMENTAL_INTEGRATION_BRANCH), false);
  assert.equal(isAllowedWorkerBranch('main', { allowIntegration: true }), false);
});

test('a failed or missing baseline blocks the incremental commit', () => {
  const passed = evaluateIncrementalBaseline({
    commands: [{ name: 'pnpm typecheck', status: 'passed', detail: 'exit 0' }],
  });
  assert.equal(passed.status, 'passed');
  assert.equal(baselineBlocksIncrementalCommit(passed), false);

  const failed = evaluateIncrementalBaseline({
    commands: [{ name: 'pnpm test', status: 'failed' }],
  });
  assert.equal(failed.status, 'failed');
  assert.equal(baselineBlocksIncrementalCommit(failed), true);

  const missing = evaluateIncrementalBaseline({ commands: [] });
  assert.equal(missing.status, 'not_run');
  assert.equal(baselineBlocksIncrementalCommit(missing), true);
});

test('release control normalises stages and worker ids', () => {
  assert.equal(normalizeStage('build'), 'build');
  assert.equal(normalizeStage('promote'), 'promote');
  assert.equal(normalizeStage('deploy'), 'failed');
  assert.equal(normalizeStage(''), 'failed');
  assert.equal(
    releaseWorkerId({ GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '2' }),
    'release:gha:123:2'
  );
});

test('release workflow is owner-triggered, serialized and runs the full checks before promotion', () => {
  const workflow = fs.readFileSync(
    path.join(repoRoot, '.github/workflows/pierrot-release.yml'),
    'utf8'
  );
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /confirm:/);
  assert.match(workflow, /group: pierrot-release/);
  assert.match(workflow, /cancel-in-progress: false/);
  assert.match(workflow, /permissions:\n\s+contents: write/);
  assert.doesNotMatch(workflow, /pull_request(?:_target)?:/);
  assert.match(workflow, /pnpm typecheck/);
  assert.match(workflow, /pnpm lint/);
  assert.match(workflow, /pnpm test --runInBand/);
  assert.match(workflow, /pnpm build/);
  assert.match(workflow, /release-control\.mjs preflight/);
  assert.match(workflow, /release-control\.mjs promote/);
  assert.match(workflow, /release-control\.mjs fail/);
  // Checks precede promotion in the file.
  assert.ok(
    workflow.indexOf('pnpm test --runInBand') < workflow.indexOf('release-control.mjs promote')
  );
  assert.ok(workflow.indexOf('pnpm build') < workflow.indexOf('release-control.mjs promote'));
  // The release workflow never calls a Vercel deployment command.
  assert.doesNotMatch(workflow, /vercel\s+(?:--prod|deploy)/i);
});

test('only main can trigger a Vercel Git deployment', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(repoRoot, 'vercel.json'), 'utf8'));
  assert.equal(vercel.git?.deploymentEnabled?.main, true);
  assert.equal(vercel.git?.deploymentEnabled?.['*'], false);
});
