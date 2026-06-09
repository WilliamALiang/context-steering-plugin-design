import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRestorePrompt,
  normalizeCheckpoint,
  renderMarkdown,
  validateCheckpoint
} from './checkpoint-lib.mjs';

const fixedNow = new Date('2026-06-09T13:30:00Z');

test('normalizeCheckpoint groups kept and edited items while excluding dropped items from summary', () => {
  const checkpoint = normalizeCheckpoint({
    source: { workspace: 'demo-workspace' },
    items: [
      { type: 'currentGoal', text: 'Build the Context Steering plugin.', status: 'kept', priority: 'high' },
      { type: 'hardConstraints', text: 'Must install through Codex marketplace.', status: 'edited' },
      { type: 'discardedAssumptions', text: 'MVP can intercept automatic compaction.', status: 'dropped' }
    ]
  }, { now: fixedNow });

  assert.equal(checkpoint.schemaVersion, '1.0');
  assert.equal(checkpoint.checkpointId, '2026-06-09T13-30-00Z');
  assert.deepEqual(checkpoint.summary.currentGoal, ['Build the Context Steering plugin.']);
  assert.deepEqual(checkpoint.summary.hardConstraints, ['Must install through Codex marketplace.']);
  assert.deepEqual(checkpoint.summary.discardedAssumptions, []);
  assert.equal(checkpoint.items[1].userEdited, true);
  assert.equal(checkpoint.items[2].status, 'dropped');
  assert.doesNotMatch(checkpoint.restorePrompt, /intercept automatic compaction/);
});

test('validateCheckpoint rejects unknown item types and statuses', () => {
  assert.throws(() => normalizeCheckpoint({
    items: [{ type: 'unknownType', text: 'Invalid type', status: 'kept' }]
  }, { now: fixedNow }), /Invalid checkpoint item type/);

  assert.throws(() => normalizeCheckpoint({
    items: [{ type: 'currentGoal', text: 'Invalid status', status: 'archived' }]
  }, { now: fixedNow }), /Invalid checkpoint item status/);
});

test('renderMarkdown includes keep, edit, and drop markers', () => {
  const checkpoint = normalizeCheckpoint({
    items: [
      { id: 'goal-1', type: 'currentGoal', text: 'Build MVP.', status: 'kept' },
      { id: 'constraint-1', type: 'hardConstraints', text: 'Use marketplace install.', status: 'edited' },
      { id: 'discarded-1', type: 'discardedAssumptions', text: 'Assume host hooks exist.', status: 'dropped' }
    ]
  }, { now: fixedNow });

  const markdown = renderMarkdown(checkpoint);

  assert.match(markdown, /# Context Steering Checkpoint/);
  assert.match(markdown, /## Current Goal/);
  assert.match(markdown, /- \[keep\] Build MVP\./);
  assert.match(markdown, /- \[edit\] Use marketplace install\./);
  assert.match(markdown, /- \[drop\] Assume host hooks exist\./);
});

test('buildRestorePrompt states priority order and excludes dropped items', () => {
  const checkpoint = normalizeCheckpoint({
    items: [
      { type: 'currentGoal', text: 'Finish checkpoint scripts.', status: 'kept' },
      { type: 'nextSteps', text: 'Run plugin validation.', status: 'kept' },
      { type: 'discardedAssumptions', text: 'Dropped text must not appear.', status: 'dropped' }
    ]
  }, { now: fixedNow });

  const prompt = buildRestorePrompt(checkpoint);

  assert.match(prompt, /Use this Context Steering checkpoint/);
  assert.match(prompt, /Latest user instructions in the current conversation still override this checkpoint/);
  assert.match(prompt, /Finish checkpoint scripts/);
  assert.match(prompt, /Run plugin validation/);
  assert.doesNotMatch(prompt, /Dropped text must not appear/);
});

test('validateCheckpoint accepts normalized checkpoints', () => {
  const checkpoint = normalizeCheckpoint({
    items: [{ type: 'risksAndQuestions', text: 'Need Codex host hooks for automatic mode.', status: 'kept' }]
  }, { now: fixedNow });

  assert.equal(validateCheckpoint(checkpoint), true);
});
