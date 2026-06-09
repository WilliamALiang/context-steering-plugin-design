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
3. Phrase `discardedAssumptions` as negative guardrails, such as "Do not assume X."
4. Prefer short, directly actionable items.
5. Output numbered candidates in chat.
6. Ask the user to reply with keep, drop, or edit instructions.

Use this display format:

```text
Context Steering candidates:

Current Goal
G1. Create a Codex marketplace-installable Context Steering plugin.

Hard Constraints
C1. MVP must not depend on automatic compaction hooks.
C2. Plugin must be installable through a Codex marketplace entry.

Discarded Assumptions
D1. Do not assume the MVP can intercept Codex automatic compression.

Reply with instructions such as:
- keep G1 C1 C2 D1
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

Schema note: `priority` must be `high`, `medium`, or `low`; omitted priority defaults to `medium`.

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
3. Restate all non-empty kept restore sections from the loaded restore prompt, with current goal, hard constraints, discarded assumptions, and next steps as minimum highlights.
4. Base restore summaries only on the loaded `restorePrompt` or checkpoint items with `status: "kept"` or `status: "edited"`; never summarize `status: "dropped"` items.
5. If the current user instruction conflicts with the checkpoint, follow the current user instruction and recommend updating the checkpoint.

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
- Do not include `status: "dropped"` items in restore summaries.
