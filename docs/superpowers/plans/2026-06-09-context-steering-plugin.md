# Context Steering Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Codex marketplace-installable `context-steering` plugin that lets users create, review, persist, and reload manual context checkpoints.

**Architecture:** The MVP is a repo-local Codex plugin under `plugins/context-steering`, installed through a repo-local marketplace file. The plugin exposes a skill-based chat workflow and uses dependency-free Node.js scripts for checkpoint schema validation, Markdown rendering, JSON persistence, history preservation, and restore prompt loading.

**Tech Stack:** Codex plugin manifest, Codex skills, Node.js ESM scripts, Node built-in test runner, JSON/Markdown checkpoint files, repo-local Codex marketplace metadata.

---

## File Structure

- `.agents/plugins/marketplace.json`: repo-local marketplace catalog that makes `context-steering` installable through Codex.
- `.gitignore`: prevents user-generated workspace checkpoints from being committed.
- `plugins/context-steering/.codex-plugin/plugin.json`: Codex plugin manifest with valid marketplace metadata and a `skills` path.
- `plugins/context-steering/README.md`: install, usage, privacy, and limitation documentation.
- `plugins/context-steering/skills/context-steering/SKILL.md`: user-facing Context Steering workflow.
- `plugins/context-steering/scripts/checkpoint-lib.mjs`: pure checkpoint schema, normalization, Markdown rendering, restore prompt, and filesystem helpers.
- `plugins/context-steering/scripts/checkpoint-lib.test.mjs`: unit tests for checkpoint behavior.
- `plugins/context-steering/scripts/context-steering.mjs`: CLI wrapper used by the skill and by manual tests.
- `plugins/context-steering/scripts/context-steering.test.mjs`: integration tests for CLI write/load/validate behavior.

## Task 1: Marketplace-Installable Plugin Shell

**Files:**
- Create: `.agents/plugins/marketplace.json`
- Create: `.gitignore`
- Create: `plugins/context-steering/.codex-plugin/plugin.json`
- Create: `plugins/context-steering/skills/context-steering/SKILL.md`
- Create: `plugins/context-steering/README.md`

- [ ] **Step 1: Create the repo-local marketplace file**

Create `.agents/plugins/marketplace.json`:

```json
{
  "name": "context-steering-local",
  "interface": {
    "displayName": "Context Steering Local"
  },
  "plugins": [
    {
      "name": "context-steering",
      "source": {
        "source": "local",
        "path": "./plugins/context-steering"
      },
      "policy": {
        "installation": "AVAILABLE",
        "authentication": "ON_INSTALL"
      },
      "category": "Developer Tools"
    }
  ]
}
```

- [ ] **Step 2: Ignore generated workspace checkpoints**

Create `.gitignore`:

```gitignore
.codex/context-steering/
```

- [ ] **Step 3: Create the Codex plugin manifest**

Create `plugins/context-steering/.codex-plugin/plugin.json`:

```json
{
  "name": "context-steering",
  "version": "0.1.0",
  "description": "Manual context checkpoint steering for long Codex sessions.",
  "author": {
    "name": "William A. Liang",
    "url": "https://github.com/WilliamALiang"
  },
  "repository": "https://github.com/WilliamALiang/context-steering-plugin-design",
  "license": "MIT",
  "keywords": [
    "codex",
    "context",
    "checkpoint",
    "steering",
    "long-session"
  ],
  "skills": "./skills/",
  "interface": {
    "displayName": "Context Steering",
    "shortDescription": "Review and reload manual context checkpoints.",
    "longDescription": "Context Steering helps Codex users preserve the current goal, constraints, decisions, discarded assumptions, and next steps during long sessions. The MVP uses manual checkpoints and does not intercept Codex automatic context compression.",
    "developerName": "William A. Liang",
    "category": "Developer Tools",
    "capabilities": [
      "Interactive",
      "Write"
    ],
    "defaultPrompt": [
      "Generate a Context Steering checkpoint.",
      "Load the latest Context Steering checkpoint.",
      "Update the current Context Steering checkpoint."
    ],
    "brandColor": "#2563EB"
  }
}
```

- [ ] **Step 4: Create a minimal initial skill**

Create `plugins/context-steering/skills/context-steering/SKILL.md`:

```markdown
---
name: context-steering
description: Use when the user asks to generate, review, save, update, or load a Context Steering checkpoint for a long Codex session.
---

# Context Steering

This skill is the user-facing workflow for manual Context Steering checkpoints.

The MVP does not intercept Codex automatic context compression. It creates user-reviewed checkpoint files that can be loaded after compaction or in a new session.
```

- [ ] **Step 5: Create initial README**

Create `plugins/context-steering/README.md`:

```markdown
# Context Steering

Context Steering is a Codex plugin for long sessions where users want explicit control over what the model should remember after context compression.

## MVP Behavior

- Generate grouped context summary candidates in chat.
- Let the user keep, drop, or edit items.
- Save the confirmed checkpoint to Markdown and JSON.
- Load the latest checkpoint after compaction or in a new session.

## Limitation

The MVP does not intercept Codex automatic context compression. Automatic pre-compaction review depends on future Codex host hooks.

## Data Boundary

The plugin writes user-confirmed checkpoint files under `.codex/context-steering/` in the active workspace. It does not store full chat transcripts and does not send checkpoint data to external services.
```

- [ ] **Step 6: Validate JSON files**

Run:

```bash
python3 -m json.tool .agents/plugins/marketplace.json >/tmp/context-steering-marketplace.json
python3 -m json.tool plugins/context-steering/.codex-plugin/plugin.json >/tmp/context-steering-plugin.json
```

Expected: both commands exit `0` and write formatted JSON to `/tmp`.

- [ ] **Step 7: Validate plugin manifest**

Run:

```bash
python3 /Users/xuyuanliang/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py plugins/context-steering
```

Expected: output indicates the plugin is valid. If the validator reports a manifest field mismatch, fix only the reported manifest field and rerun this command.

- [ ] **Step 8: Commit plugin shell**

Run:

```bash
git add .agents/plugins/marketplace.json .gitignore plugins/context-steering/.codex-plugin/plugin.json plugins/context-steering/skills/context-steering/SKILL.md plugins/context-steering/README.md
git commit -m "feat: scaffold context steering plugin"
```

## Task 2: Checkpoint Library

**Files:**
- Create: `plugins/context-steering/scripts/checkpoint-lib.test.mjs`
- Create: `plugins/context-steering/scripts/checkpoint-lib.mjs`

- [ ] **Step 1: Write failing checkpoint library tests**

Create `plugins/context-steering/scripts/checkpoint-lib.test.mjs`:

```javascript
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
node --test plugins/context-steering/scripts/checkpoint-lib.test.mjs
```

Expected: FAIL with an error like `Cannot find module` for `checkpoint-lib.mjs`.

- [ ] **Step 3: Implement checkpoint library**

Create `plugins/context-steering/scripts/checkpoint-lib.mjs`:

```javascript
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

export const CHECKPOINT_SCHEMA_VERSION = '1.0';

export const ITEM_TYPES = [
  'currentGoal',
  'hardConstraints',
  'userPreferences',
  'keyDecisions',
  'discardedAssumptions',
  'nextSteps',
  'risksAndQuestions'
];

export const ITEM_STATUSES = ['kept', 'dropped', 'edited'];

export const ITEM_PRIORITIES = ['high', 'medium', 'low'];

const TYPE_LABELS = {
  currentGoal: 'Current Goal',
  hardConstraints: 'Hard Constraints',
  userPreferences: 'User Preferences',
  keyDecisions: 'Key Decisions',
  discardedAssumptions: 'Discarded Assumptions',
  nextSteps: 'Next Steps',
  risksAndQuestions: 'Risks And Open Questions'
};

const TYPE_PREFIXES = {
  currentGoal: 'goal',
  hardConstraints: 'constraint',
  userPreferences: 'pref',
  keyDecisions: 'decision',
  discardedAssumptions: 'discarded',
  nextSteps: 'next',
  risksAndQuestions: 'risk'
};

const STATUS_MARKERS = {
  kept: 'keep',
  dropped: 'drop',
  edited: 'edit'
};

export function checkpointIdFromDate(date) {
  return date.toISOString().replace(/:/g, '-').replace(/\.\d{3}Z$/, 'Z');
}

export function emptySummary() {
  return Object.fromEntries(ITEM_TYPES.map((type) => [type, []]));
}

export function normalizeCheckpoint(input, options = {}) {
  const now = options.now ?? new Date();
  const checkpointId = input.checkpointId ?? checkpointIdFromDate(now);
  const source = {
    mode: input.source?.mode ?? 'manual-chat-review',
    workspace: input.source?.workspace ?? options.workspace ?? basename(process.cwd()),
    createdBy: input.source?.createdBy ?? 'context-steering'
  };
  const counters = Object.fromEntries(ITEM_TYPES.map((type) => [type, 0]));
  const items = (input.items ?? []).map((item) => normalizeItem(item, counters, now));
  const summary = summarizeItems(items);
  const checkpoint = {
    schemaVersion: input.schemaVersion ?? CHECKPOINT_SCHEMA_VERSION,
    checkpointId,
    source,
    summary,
    items,
    restorePrompt: ''
  };
  checkpoint.restorePrompt = input.restorePrompt ?? buildRestorePrompt(checkpoint);
  validateCheckpoint(checkpoint);
  return checkpoint;
}

function normalizeItem(item, counters, now) {
  const type = item.type;
  if (!ITEM_TYPES.includes(type)) {
    throw new Error(`Invalid checkpoint item type: ${type}`);
  }

  const status = item.status ?? 'kept';
  if (!ITEM_STATUSES.includes(status)) {
    throw new Error(`Invalid checkpoint item status: ${status}`);
  }

  const priority = item.priority ?? 'medium';
  if (!ITEM_PRIORITIES.includes(priority)) {
    throw new Error(`Invalid checkpoint item priority: ${priority}`);
  }

  const text = String(item.text ?? '').trim();
  if (!text) {
    throw new Error('Checkpoint item text is required');
  }

  counters[type] += 1;

  return {
    id: item.id ?? `${TYPE_PREFIXES[type]}-${counters[type]}`,
    type,
    text,
    status,
    priority,
    userEdited: Boolean(item.userEdited ?? status === 'edited'),
    createdAt: item.createdAt ?? now.toISOString()
  };
}

export function summarizeItems(items) {
  const summary = emptySummary();
  for (const item of items) {
    if (item.status === 'dropped') {
      continue;
    }
    summary[item.type].push(item.text);
  }
  return summary;
}

export function buildRestorePrompt(checkpoint) {
  const sections = [];
  for (const type of ITEM_TYPES) {
    const values = checkpoint.summary?.[type] ?? [];
    if (values.length === 0) {
      continue;
    }
    sections.push(`## ${TYPE_LABELS[type]}\n${values.map((value) => `- ${value}`).join('\n')}`);
  }

  const body = sections.length > 0 ? sections.join('\n\n') : 'No kept checkpoint items are available.';

  return [
    'Use this Context Steering checkpoint as the steering context for the next turn.',
    'Latest user instructions in the current conversation still override this checkpoint.',
    'Dropped items and older chat history must not override the checkpoint.',
    '',
    body
  ].join('\n');
}

export function renderMarkdown(checkpoint) {
  validateCheckpoint(checkpoint);
  const lines = [
    '# Context Steering Checkpoint',
    '',
    `Checkpoint ID: ${checkpoint.checkpointId}`,
    `Mode: ${checkpoint.source.mode}`,
    `Workspace: ${checkpoint.source.workspace}`,
    ''
  ];

  for (const type of ITEM_TYPES) {
    lines.push(`## ${TYPE_LABELS[type]}`);
    const items = checkpoint.items.filter((item) => item.type === type);
    if (items.length === 0) {
      lines.push('- [empty] No items');
    } else {
      for (const item of items) {
        lines.push(`- [${STATUS_MARKERS[item.status]}] ${item.text}`);
      }
    }
    lines.push('');
  }

  lines.push('## Restore Prompt');
  lines.push('');
  lines.push('```text');
  lines.push(checkpoint.restorePrompt);
  lines.push('```');
  lines.push('');

  return lines.join('\n');
}

export function validateCheckpoint(checkpoint) {
  if (checkpoint.schemaVersion !== CHECKPOINT_SCHEMA_VERSION) {
    throw new Error(`Unsupported checkpoint schema version: ${checkpoint.schemaVersion}`);
  }
  if (!checkpoint.checkpointId) {
    throw new Error('checkpointId is required');
  }
  if (!checkpoint.source || typeof checkpoint.source.workspace !== 'string') {
    throw new Error('source.workspace is required');
  }
  if (!checkpoint.summary) {
    throw new Error('summary is required');
  }
  for (const type of ITEM_TYPES) {
    if (!Array.isArray(checkpoint.summary[type])) {
      throw new Error(`summary.${type} must be an array`);
    }
  }
  if (!Array.isArray(checkpoint.items)) {
    throw new Error('items must be an array');
  }
  for (const item of checkpoint.items) {
    normalizeItem(item, Object.fromEntries(ITEM_TYPES.map((type) => [type, 0])), new Date(item.createdAt ?? Date.now()));
  }
  if (typeof checkpoint.restorePrompt !== 'string' || checkpoint.restorePrompt.trim() === '') {
    throw new Error('restorePrompt is required');
  }
  return true;
}

export function readJsonFile(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

export function checkpointDir(workspacePath) {
  return join(workspacePath, '.codex', 'context-steering');
}

export function checkpointPaths(workspacePath) {
  const dir = checkpointDir(workspacePath);
  return {
    dir,
    historyDir: join(dir, 'history'),
    jsonPath: join(dir, 'checkpoint.json'),
    markdownPath: join(dir, 'checkpoint.md')
  };
}

export function writeCheckpoint(workspacePath, checkpoint) {
  validateCheckpoint(checkpoint);
  const paths = checkpointPaths(workspacePath);
  mkdirSync(paths.historyDir, { recursive: true });
  preserveExistingCheckpoint(paths);
  writeFileSync(paths.jsonPath, `${JSON.stringify(checkpoint, null, 2)}\n`);
  writeFileSync(paths.markdownPath, renderMarkdown(checkpoint));
  return paths;
}

export function loadCheckpoint(workspacePath) {
  const paths = checkpointPaths(workspacePath);
  if (!existsSync(paths.jsonPath)) {
    throw new Error(`No Context Steering checkpoint found at ${paths.jsonPath}`);
  }
  const checkpoint = readJsonFile(paths.jsonPath);
  validateCheckpoint(checkpoint);
  return checkpoint;
}

function preserveExistingCheckpoint(paths) {
  if (!existsSync(paths.jsonPath) && !existsSync(paths.markdownPath)) {
    return;
  }
  const stamp = checkpointIdFromDate(new Date());
  if (existsSync(paths.jsonPath)) {
    copyFileSync(paths.jsonPath, join(paths.historyDir, `${stamp}.json`));
  }
  if (existsSync(paths.markdownPath)) {
    copyFileSync(paths.markdownPath, join(paths.historyDir, `${stamp}.md`));
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run:

```bash
node --test plugins/context-steering/scripts/checkpoint-lib.test.mjs
```

Expected: PASS for all five tests.

- [ ] **Step 5: Commit checkpoint library**

Run:

```bash
git add plugins/context-steering/scripts/checkpoint-lib.mjs plugins/context-steering/scripts/checkpoint-lib.test.mjs
git commit -m "feat: add checkpoint library"
```

## Task 3: Checkpoint CLI

**Files:**
- Create: `plugins/context-steering/scripts/context-steering.test.mjs`
- Create: `plugins/context-steering/scripts/context-steering.mjs`

- [ ] **Step 1: Write failing CLI integration tests**

Create `plugins/context-steering/scripts/context-steering.test.mjs`:

```javascript
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';

const cliPath = new URL('./context-steering.mjs', import.meta.url).pathname;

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
```

- [ ] **Step 2: Run CLI tests to verify they fail because the CLI is missing**

Run:

```bash
node --test plugins/context-steering/scripts/context-steering.test.mjs
```

Expected: FAIL with an error like `Cannot find module` for `context-steering.mjs`.

- [ ] **Step 3: Implement CLI wrapper**

Create `plugins/context-steering/scripts/context-steering.mjs`:

```javascript
#!/usr/bin/env node
import {
  loadCheckpoint,
  normalizeCheckpoint,
  readJsonFile,
  validateCheckpoint,
  writeCheckpoint
} from './checkpoint-lib.mjs';

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const options = { command };

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === '--input') {
      options.input = rest[index + 1];
      index += 1;
    } else if (arg === '--workspace') {
      options.workspace = rest[index + 1];
      index += 1;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function usage() {
  return [
    'Usage:',
    '  node scripts/context-steering.mjs write --input <checkpoint-input.json> --workspace <workspace>',
    '  node scripts/context-steering.mjs load --workspace <workspace> [--json]',
    '  node scripts/context-steering.mjs validate --input <checkpoint-input.json>'
  ].join('\n');
}

function requireOption(options, name) {
  if (!options[name]) {
    throw new Error(`Missing required option --${name}`);
  }
  return options[name];
}

export function run(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help || !options.command) {
    return usage();
  }

  if (options.command === 'write') {
    const inputPath = requireOption(options, 'input');
    const workspace = requireOption(options, 'workspace');
    const raw = readJsonFile(inputPath);
    const checkpoint = normalizeCheckpoint(raw, { workspace: raw.source?.workspace });
    const paths = writeCheckpoint(workspace, checkpoint);
    return `Wrote Context Steering checkpoint\nJSON: ${paths.jsonPath}\nMarkdown: ${paths.markdownPath}\n`;
  }

  if (options.command === 'load') {
    const workspace = requireOption(options, 'workspace');
    const checkpoint = loadCheckpoint(workspace);
    if (options.json) {
      return `${JSON.stringify(checkpoint, null, 2)}\n`;
    }
    return `${checkpoint.restorePrompt}\n`;
  }

  if (options.command === 'validate') {
    const inputPath = requireOption(options, 'input');
    const checkpoint = normalizeCheckpoint(readJsonFile(inputPath));
    validateCheckpoint(checkpoint);
    return 'Context Steering checkpoint input is valid\n';
  }

  throw new Error(`Unknown command: ${options.command}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    process.stdout.write(run());
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
```

- [ ] **Step 4: Run all script tests**

Run:

```bash
node --test plugins/context-steering/scripts/*.test.mjs
```

Expected: PASS for all checkpoint library and CLI tests.

- [ ] **Step 5: Commit CLI**

Run:

```bash
git add plugins/context-steering/scripts/context-steering.mjs plugins/context-steering/scripts/context-steering.test.mjs
git commit -m "feat: add context steering CLI"
```

## Task 4: Full Context Steering Skill Workflow

**Files:**
- Modify: `plugins/context-steering/skills/context-steering/SKILL.md`

- [ ] **Step 1: Replace the initial skill with the full workflow**

Replace `plugins/context-steering/skills/context-steering/SKILL.md` with:

```markdown
---
name: context-steering
description: Use when the user asks to generate, review, save, update, or load a Context Steering checkpoint for a long Codex session.
---

# Context Steering

Context Steering creates manual, user-reviewed checkpoints for long Codex sessions.

## Boundaries

- This skill does not intercept Codex automatic context compression.
- This skill does not edit Codex internal compaction summaries.
- This skill does not store full chat transcripts.
- Latest user instructions in the current conversation override any loaded checkpoint.
- Dropped items must not be used as restore context.

## Storage

Write checkpoint files to the active workspace:

```text
.codex/context-steering/checkpoint.md
.codex/context-steering/checkpoint.json
.codex/context-steering/history/
```

## Candidate Groups

Generate candidates grouped by these exact JSON item types:

- `currentGoal`
- `hardConstraints`
- `userPreferences`
- `keyDecisions`
- `discardedAssumptions`
- `nextSteps`
- `risksAndQuestions`

## Generate Review Candidates

When the user asks to generate or review a checkpoint:

1. Summarize only the currently visible conversation and workspace facts.
2. Do not include stale assumptions if the user rejected them.
3. Prefer short, directly actionable items.
4. Output numbered candidates in chat.
5. Ask the user to reply with keep, drop, or edit instructions.

Use this display format:

```text
Context Steering candidates:

Current Goal
G1. Create a Codex marketplace-installable Context Steering plugin.

Hard Constraints
C1. MVP must not depend on automatic compaction hooks.
C2. Plugin must be installable through a Codex marketplace entry.

Discarded Assumptions
D1. The MVP can intercept Codex automatic compression.

Reply with instructions such as:
- keep G1 C1 C2
- drop D1
- edit C1: MVP is a manual checkpoint workflow until Codex exposes compaction hooks
```

## Apply Review And Write Checkpoint

When the user gives review instructions:

1. Apply the user's keep, drop, and edit choices to the candidate list.
2. Build a checkpoint input JSON object with `items`.
3. Mark edited items with `status: "edited"` and `userEdited: true`.
4. Mark dropped items with `status: "dropped"`.
5. Mark retained unchanged items with `status: "kept"`.
6. Run the checkpoint CLI from the plugin root.

The JSON object must use this shape:

```json
{
  "source": {
    "mode": "manual-chat-review",
    "workspace": "active-workspace-name",
    "createdBy": "context-steering"
  },
  "items": [
    {
      "type": "currentGoal",
      "text": "Create a Codex marketplace-installable Context Steering plugin.",
      "status": "kept",
      "priority": "high"
    }
  ]
}
```

Run:

```bash
node <plugin-root>/scripts/context-steering.mjs write --input <review-json-path> --workspace <workspace-path>
```

After writing, tell the user:

```text
Context Steering checkpoint written:
- .codex/context-steering/checkpoint.md
- .codex/context-steering/checkpoint.json

After compaction or in a new session, ask: "Load the latest Context Steering checkpoint."
```

## Load Checkpoint

When the user asks to load or restore a checkpoint:

1. Run the CLI load command.
2. Treat the returned restore prompt as active steering context.
3. Restate the restored current goal, hard constraints, discarded assumptions, and next steps.
4. If the current user instruction conflicts with the checkpoint, follow the current user instruction and recommend updating the checkpoint.

Run:

```bash
node <plugin-root>/scripts/context-steering.mjs load --workspace <workspace-path>
```

## Update Checkpoint

When the user changes direction after loading a checkpoint:

1. State the conflict or change in one sentence.
2. Ask whether to update the checkpoint if the user has not already requested it.
3. If requested, regenerate candidates from the current conversation plus loaded checkpoint.
4. Write a new checkpoint; the CLI preserves the previous files in `history/`.

## Response Style

- Keep checkpoint review output concise.
- Use item IDs for review.
- Do not claim automatic compaction interception.
- Do not include dropped items in restore summaries.
```

- [ ] **Step 2: Check skill text for forbidden claims**

Run:

```bash
rg -n "intercept|automatic.*pause|internal compaction|unfinished marker" plugins/context-steering/skills/context-steering/SKILL.md
```

Expected: matches for `intercept` and `internal compaction` only appear in boundary statements saying the MVP does not do those things. There should be no unfinished-marker matches.

- [ ] **Step 3: Validate plugin after skill update**

Run:

```bash
python3 /Users/xuyuanliang/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py plugins/context-steering
```

Expected: output indicates the plugin is valid.

- [ ] **Step 4: Commit skill workflow**

Run:

```bash
git add plugins/context-steering/skills/context-steering/SKILL.md
git commit -m "feat: define context steering skill workflow"
```

## Task 5: Documentation And Safety Review

**Files:**
- Modify: `plugins/context-steering/README.md`

- [ ] **Step 1: Replace README with complete install and safety documentation**

Replace `plugins/context-steering/README.md` with:

```markdown
# Context Steering

Context Steering is a Codex plugin for long development sessions. It lets users create a manual, user-reviewed checkpoint of what Codex should remember after context compression.

## What It Does

- Generates grouped checkpoint candidates in chat.
- Lets the user keep, drop, or edit candidate items.
- Writes the confirmed checkpoint to Markdown and JSON.
- Loads the latest checkpoint after automatic compaction or in a new session.

## What It Does Not Do

- It does not intercept Codex automatic context compression.
- It does not modify Codex internal compaction summaries.
- It does not pause Codex automatically before compaction.
- It does not store complete chat transcripts.
- It does not send checkpoint data to external services.

## Data Written

The plugin writes files only inside the active workspace:

```text
.codex/context-steering/checkpoint.md
.codex/context-steering/checkpoint.json
.codex/context-steering/history/
```

`checkpoint.md` is human-readable. `checkpoint.json` is used for restore. Previous checkpoint files are copied to `history/` before a new checkpoint overwrites the active files.

## Install From This Repository

From the repository root, add the repo-local marketplace:

```bash
codex plugin marketplace add .agents/plugins
codex plugin add context-steering@context-steering-local
```

Start a new Codex thread after installing so the skill is loaded.

## Local Development Update

After changing the plugin, update its Codex cachebuster and reinstall:

```bash
python3 /Users/xuyuanliang/.codex/skills/.system/plugin-creator/scripts/update_plugin_cachebuster.py plugins/context-steering
codex plugin add context-steering@context-steering-local
```

Start a new Codex thread after reinstalling.

## Manual Script Test

Create a checkpoint input file:

```json
{
  "source": {
    "mode": "manual-chat-review",
    "workspace": "demo",
    "createdBy": "context-steering"
  },
  "items": [
    {
      "type": "currentGoal",
      "text": "Build the Context Steering plugin.",
      "status": "kept",
      "priority": "high"
    }
  ]
}
```

Write the checkpoint:

```bash
node plugins/context-steering/scripts/context-steering.mjs write --input /tmp/context-steering-input.json --workspace .
```

Load the restore prompt:

```bash
node plugins/context-steering/scripts/context-steering.mjs load --workspace .
```

## Future Upgrade

If Codex exposes host-level compaction hooks later, this plugin can reuse the same checkpoint item model and review operations for automatic pre-compaction review.
```

- [ ] **Step 2: Verify README has no unsupported promise**

Run:

```bash
rg -n "does intercept|does modify|automatic pre-compaction review$|unfinished marker" plugins/context-steering/README.md
```

Expected: no matches.

- [ ] **Step 3: Commit README**

Run:

```bash
git add plugins/context-steering/README.md
git commit -m "docs: document context steering plugin"
```

## Task 6: End-To-End Validation And Install Smoke

**Files:**
- Modify only if validation finds a concrete issue: `.agents/plugins/marketplace.json`, `plugins/context-steering/.codex-plugin/plugin.json`, `plugins/context-steering/README.md`

- [ ] **Step 1: Run all script tests**

Run:

```bash
node --test plugins/context-steering/scripts/*.test.mjs
```

Expected: PASS for all tests.

- [ ] **Step 2: Validate JSON files**

Run:

```bash
python3 -m json.tool .agents/plugins/marketplace.json >/tmp/context-steering-marketplace.json
python3 -m json.tool plugins/context-steering/.codex-plugin/plugin.json >/tmp/context-steering-plugin.json
```

Expected: both commands exit `0`.

- [ ] **Step 3: Validate Codex plugin**

Run:

```bash
python3 /Users/xuyuanliang/.codex/skills/.system/plugin-creator/scripts/validate_plugin.py plugins/context-steering
```

Expected: output indicates the plugin is valid.

- [ ] **Step 4: Run manual checkpoint smoke test**

Create `/tmp/context-steering-smoke.json` with this content:

```json
{
  "source": {
    "mode": "manual-chat-review",
    "workspace": "smoke-test",
    "createdBy": "context-steering"
  },
  "items": [
    {
      "type": "currentGoal",
      "text": "Smoke test the Context Steering plugin.",
      "status": "kept",
      "priority": "high"
    },
    {
      "type": "discardedAssumptions",
      "text": "Dropped smoke item appears in restore prompt.",
      "status": "dropped",
      "priority": "low"
    }
  ]
}
```

Run:

```bash
node plugins/context-steering/scripts/context-steering.mjs write --input /tmp/context-steering-smoke.json --workspace .
node plugins/context-steering/scripts/context-steering.mjs load --workspace .
```

Expected: load output includes `Smoke test the Context Steering plugin.` and does not include `Dropped smoke item appears in restore prompt.`

- [ ] **Step 5: Confirm generated checkpoint files are ignored**

Run:

```bash
git status --short
```

Expected: `.codex/context-steering/` does not appear in git status.

- [ ] **Step 6: Install marketplace for local Codex testing**

Run:

```bash
codex plugin marketplace add .agents/plugins
codex plugin add context-steering@context-steering-local
```

Expected: Codex installs `context-steering` from the repo-local marketplace. If Codex reports the marketplace already exists, continue with the `codex plugin add` command.

- [ ] **Step 7: Commit validation fixes if any were required**

If previous steps required fixes, run:

```bash
git add .agents/plugins/marketplace.json plugins/context-steering/.codex-plugin/plugin.json plugins/context-steering/README.md
git commit -m "fix: pass context steering plugin validation"
```

If no files changed, do not create an empty commit.

## Task 7: Final Repository Handoff

**Files:**
- Modify: none unless final validation requires a concrete fix.

- [ ] **Step 1: Confirm final status**

Run:

```bash
git status --short
git log --oneline -5
```

Expected: working tree is clean and recent commits show the plugin shell, library, CLI, skill, and docs.

- [ ] **Step 2: Add GitHub remote when user approves uploading code**

Run:

```bash
git remote add origin https://github.com/WilliamALiang/context-steering-plugin-design.git
```

Expected: `git remote -v` shows `origin` for fetch and push.

- [ ] **Step 3: Push code when user approves uploading code**

Run:

```bash
git branch -M main
git push -u origin main
```

Expected: GitHub receives the plugin code. Do not push the design-only state before implementation, because the user requested uploading code later.

## Self-Review

- Spec coverage: Tasks cover marketplace installation, manifest validation, skill workflow, manual chat review, Markdown/JSON checkpoints, restore prompt loading, history preservation, safety documentation, and the future hook boundary.
- Marker scan: The plan contains no unfinished work markers or deferred implementation instructions.
- Type consistency: Item types match the design spec exactly: `currentGoal`, `hardConstraints`, `userPreferences`, `keyDecisions`, `discardedAssumptions`, `nextSteps`, and `risksAndQuestions`. Item statuses match the design spec exactly: `kept`, `dropped`, and `edited`.
- Scope check: The plan builds the manual checkpoint MVP only. It does not implement host-level automatic compaction hooks.
