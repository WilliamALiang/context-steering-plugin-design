import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const cliPath = new URL('./context-steering.mjs', import.meta.url).pathname;

test('top-level help prints usage', () => {
  const result = spawnSync('node', [cliPath, '--help'], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
});

test('no command prints usage', () => {
  const result = spawnSync('node', [cliPath], { encoding: 'utf8' });

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage:/);
});

function tmpWorkspace() {
  return mkdtempSync(join(tmpdir(), 'context-steering-workspace-'));
}

function writeInput(workspace, input) {
  const inputPath = join(workspace, 'input.json');
  writeFileSync(inputPath, `${JSON.stringify(input, null, 2)}\n`);
  return inputPath;
}

test('write command creates JSON and Markdown checkpoints', () => {
  const workspace = tmpWorkspace();
  const inputPath = writeInput(workspace, {
    source: { workspace: 'cli-test' },
    items: [
      { type: 'currentGoal', text: 'Create CLI checkpoint writer.', status: 'kept' },
      { type: 'discardedAssumptions', text: 'Dropped items enter restore prompt.', status: 'dropped' }
    ]
  });

  const output = execFileSync('node', [cliPath, 'write', '--input', inputPath, '--workspace', workspace], { encoding: 'utf8' });
  const checkpoint = JSON.parse(readFileSync(join(workspace, '.codex/context-steering/checkpoint.json'), 'utf8'));
  const markdown = readFileSync(join(workspace, '.codex/context-steering/checkpoint.md'), 'utf8');

  assert.match(output, /Wrote Context Steering checkpoint/);
  assert.equal(checkpoint.source.workspace, 'cli-test');
  assert.match(markdown, /Create CLI checkpoint writer/);
  assert.doesNotMatch(checkpoint.restorePrompt, /Dropped items enter restore prompt/);
});

test('write command uses CLI workspace as source fallback', () => {
  const workspace = tmpWorkspace();
  const inputPath = writeInput(workspace, {
    items: [{ type: 'currentGoal', text: 'Use CLI workspace fallback.', status: 'kept' }]
  });

  execFileSync('node', [cliPath, 'write', '--input', inputPath, '--workspace', workspace], { encoding: 'utf8' });
  const checkpoint = JSON.parse(readFileSync(join(workspace, '.codex/context-steering/checkpoint.json'), 'utf8'));

  assert.equal(checkpoint.source.workspace, workspace);
});

test('load command prints restore prompt text by default', () => {
  const workspace = tmpWorkspace();
  const inputPath = writeInput(workspace, {
    source: { workspace: 'load-test' },
    items: [{ type: 'nextSteps', text: 'Run plugin validation.', status: 'kept' }]
  });

  execFileSync('node', [cliPath, 'write', '--input', inputPath, '--workspace', workspace], { encoding: 'utf8' });
  const output = execFileSync('node', [cliPath, 'load', '--workspace', workspace], { encoding: 'utf8' });

  assert.match(output, /Use this Context Steering checkpoint/);
  assert.match(output, /Run plugin validation/);
});

test('load command can print full checkpoint JSON', () => {
  const workspace = tmpWorkspace();
  const inputPath = writeInput(workspace, {
    source: { workspace: 'json-load-test' },
    items: [{ type: 'hardConstraints', text: 'Use repo-local marketplace.', status: 'kept' }]
  });

  execFileSync('node', [cliPath, 'write', '--input', inputPath, '--workspace', workspace], { encoding: 'utf8' });
  const output = execFileSync('node', [cliPath, 'load', '--workspace', workspace, '--json'], { encoding: 'utf8' });
  const checkpoint = JSON.parse(output);

  assert.equal(checkpoint.source.workspace, 'json-load-test');
});

test('validate command exits non-zero for invalid input', () => {
  const workspace = tmpWorkspace();
  const inputPath = writeInput(workspace, {
    items: [{ type: 'badType', text: 'Invalid', status: 'kept' }]
  });

  const result = spawnSync('node', [cliPath, 'validate', '--input', inputPath], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid checkpoint item type/);
});

test('unknown command with help exits non-zero', () => {
  const result = spawnSync('node', [cliPath, 'does-not-exist', '--help'], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unknown command/);
});

test('validate rejects unsupported workspace option', () => {
  const workspace = tmpWorkspace();
  const inputPath = writeInput(workspace, {
    items: [{ type: 'currentGoal', text: 'Valid input.', status: 'kept' }]
  });

  const result = spawnSync('node', [cliPath, 'validate', '--workspace', workspace, '--input', inputPath], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unsupported option --workspace for validate/);
});
