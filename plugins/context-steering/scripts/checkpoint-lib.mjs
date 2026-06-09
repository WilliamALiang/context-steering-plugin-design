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
  checkpoint.restorePrompt = buildRestorePrompt(checkpoint);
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
    'Priority order: high -> medium -> low.',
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
  validateCheckpointMetadata(checkpoint);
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
    validateCheckpointItem(item);
  }
  if (typeof checkpoint.restorePrompt !== 'string' || checkpoint.restorePrompt.trim() === '') {
    throw new Error('restorePrompt is required');
  }
  const expectedSummary = summarizeItems(checkpoint.items);
  for (const type of ITEM_TYPES) {
    if (!arraysEqual(checkpoint.summary[type], expectedSummary[type])) {
      throw new Error('summary must match checkpoint items');
    }
  }
  const expectedRestorePrompt = buildRestorePrompt({
    ...checkpoint,
    summary: expectedSummary
  });
  if (checkpoint.restorePrompt !== expectedRestorePrompt) {
    throw new Error('restorePrompt must match checkpoint items');
  }
  return true;
}

function validateCheckpointMetadata(checkpoint) {
  if (checkpoint.schemaVersion !== CHECKPOINT_SCHEMA_VERSION) {
    throw new Error(`Unsupported checkpoint schema version: ${checkpoint.schemaVersion}`);
  }
  if (!checkpoint.checkpointId) {
    throw new Error('checkpointId is required');
  }
  if (!checkpoint.source || typeof checkpoint.source.workspace !== 'string') {
    throw new Error('source.workspace is required');
  }
}

function validateCheckpointItem(item) {
  if (typeof item.id !== 'string' || item.id.trim() === '') {
    throw new Error('Checkpoint item id is required');
  }
  if (!ITEM_TYPES.includes(item.type)) {
    throw new Error(`Invalid checkpoint item type: ${item.type}`);
  }
  if (typeof item.text !== 'string' || item.text.trim() === '') {
    throw new Error('Checkpoint item text is required');
  }
  if (!Object.hasOwn(item, 'status') || item.status === undefined) {
    throw new Error('Checkpoint item status is required');
  }
  if (!ITEM_STATUSES.includes(item.status)) {
    throw new Error(`Invalid checkpoint item status: ${item.status}`);
  }
  if (!Object.hasOwn(item, 'priority') || item.priority === undefined) {
    throw new Error('Checkpoint item priority is required');
  }
  if (!ITEM_PRIORITIES.includes(item.priority)) {
    throw new Error(`Invalid checkpoint item priority: ${item.priority}`);
  }
  if (typeof item.userEdited !== 'boolean') {
    throw new Error('Checkpoint item userEdited is required');
  }
  if (typeof item.createdAt !== 'string' || item.createdAt.trim() === '' || Number.isNaN(Date.parse(item.createdAt))) {
    throw new Error('Checkpoint item createdAt is required');
  }
}

function arraysEqual(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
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
  validateCheckpointMetadata(checkpoint);
  validatePersistedItems(checkpoint);
  return normalizeCheckpoint({
    schemaVersion: checkpoint.schemaVersion,
    checkpointId: checkpoint.checkpointId,
    source: checkpoint.source,
    items: checkpoint.items
  });
}

function validatePersistedItems(checkpoint) {
  if (!Array.isArray(checkpoint.items)) {
    throw new Error('items must be an array');
  }
  for (const item of checkpoint.items) {
    validateCheckpointItem(item);
  }
}

function preserveExistingCheckpoint(paths) {
  if (!existsSync(paths.jsonPath) && !existsSync(paths.markdownPath)) {
    return;
  }
  const stamp = checkpointIdFromDate(new Date());
  if (existsSync(paths.jsonPath)) {
    copyFileSync(paths.jsonPath, uniqueHistoryPath(paths.historyDir, stamp, 'json'));
  }
  if (existsSync(paths.markdownPath)) {
    copyFileSync(paths.markdownPath, uniqueHistoryPath(paths.historyDir, stamp, 'md'));
  }
}

function uniqueHistoryPath(historyDir, stamp, extension) {
  let index = 0;
  while (true) {
    const suffix = index === 0 ? '' : `-${index}`;
    const filePath = join(historyDir, `${stamp}${suffix}.${extension}`);
    if (!existsSync(filePath)) {
      return filePath;
    }
    index += 1;
  }
}
