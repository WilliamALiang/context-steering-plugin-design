# Context Steering Codex Plugin Design

## Summary

Context Steering is a Codex plugin concept for long development sessions where the user wants more control over what survives context compression. The plugin helps users create an explicit, user-reviewed checkpoint of the current goal, constraints, decisions, discarded assumptions, and next steps.

The MVP does not depend on Codex exposing automatic context-compaction hooks. It is a manual checkpoint workflow delivered as a Codex marketplace-installable plugin. Future versions can integrate with Codex host hooks if Codex exposes a compaction lifecycle API.

## Goals

- Let advanced Codex users calibrate what the model should remember and forget during long sessions.
- Provide a marketplace-installable Codex plugin rather than a loose local script.
- Support a manual review flow that works without host-level auto-compaction hooks.
- Persist confirmed steering context outside chat history so it can be reloaded after compaction or in a new session.
- Keep a clear future upgrade path for automatic compaction review when Codex exposes the required hooks.

## Non-Goals

- The MVP will not intercept Codex automatic context compression.
- The MVP will not modify Codex internal compaction summaries.
- The MVP will not pause execution automatically when the context window approaches a limit.
- The plugin will not store full chat transcripts. It stores only user-confirmed structured summary items.
- A visual review UI is not part of the MVP. The first review experience happens in chat.

## Target Users

The primary users are developers running long, complex Codex sessions where requirements, constraints, and assumptions change over time. They need a way to preserve the current working direction while removing stale or misleading history.

## Product Shape

The MVP is a manual steering checkpoint plugin:

1. The user asks Codex to generate a Context Steering checkpoint.
2. The plugin workflow asks Codex to produce a structured summary candidate list from the currently visible context.
3. Codex shows numbered summary items in chat, grouped by type.
4. The user keeps, drops, or edits those items using natural language or item IDs.
5. The plugin writes a confirmed checkpoint to Markdown and JSON files.
6. After automatic compaction or in a new session, the user asks Codex to load the latest checkpoint.
7. Codex restores the confirmed goal, constraints, decisions, discarded assumptions, and next steps from the checkpoint.

This does not prevent Codex from compressing context. Instead, it moves the user-confirmed working context into explicit workspace files that can survive compaction.

## Codex Plugin Installation Constraint

The plugin must be designed for Codex plugin marketplace installation.

The recommended plugin name is `context-steering`. The plugin source should include `.codex-plugin/plugin.json` and use only manifest fields accepted by Codex plugin validation.

The marketplace entry should use this shape:

```json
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
```

The default distribution path is the personal plugin marketplace at `~/.agents/plugins/marketplace.json`. A repo-local marketplace can be used only if the project explicitly chooses to own marketplace distribution in the repository.

Implementation must validate the plugin before handoff with the plugin validation script. Local plugin updates should use the Codex cachebuster and reinstall workflow rather than hand-editing installed plugin state.

## MVP Components

### Skill Layer

The skill layer is the primary user-facing interface. It defines workflows for:

- Generating a checkpoint candidate list.
- Applying user review choices.
- Writing Markdown and JSON checkpoint files.
- Loading the latest checkpoint into the current conversation.
- Updating an existing checkpoint when the current user instruction supersedes it.

The first implementation should expose these behaviors through `skills/context-steering/SKILL.md`.

### Script Layer

Scripts should handle deterministic file operations and schema validation. This keeps structured parsing and persistence out of prompt text.

Expected script responsibilities:

- Read and write checkpoint JSON.
- Render checkpoint Markdown.
- Validate checkpoint schema.
- Select the latest checkpoint.
- Preserve history files when a checkpoint is updated.

### Data Layer

The plugin writes checkpoint files inside the active workspace:

```text
.codex/context-steering/checkpoint.md
.codex/context-steering/checkpoint.json
.codex/context-steering/history/
```

`checkpoint.md` is for user inspection and manual correction. `checkpoint.json` is for stable machine loading and restore prompt generation. `history/` preserves previous versions and prevents silent overwrite of user-confirmed context.

### Manifest Layer

The plugin manifest should declare only real capabilities. If the MVP only ships skills and scripts, it should not declare `mcpServers` or `apps`.

## Candidate Summary Groups

Summary items are grouped by meaning, not by timeline:

- Current goal
- Hard constraints
- User preferences
- Key decisions
- Discarded assumptions
- Next steps
- Risks and open questions

This grouping is intentional. Context Steering is not a transcript review tool; it is a forward-looking steering tool for the next model turns.

## Review Operations

The MVP supports three review operations:

- Keep: include the item in the next checkpoint.
- Drop: exclude the item from restore context.
- Edit: replace the item text with the user-corrected version.

The model may infer item types, but the MVP should not require users to manually tag item categories. Manual type tagging can be added later if needed.

## Checkpoint JSON Model

The JSON checkpoint should be stable and mergeable:

```json
{
  "schemaVersion": "1.0",
  "checkpointId": "2026-06-09T13-30-00Z",
  "source": {
    "mode": "manual-chat-review",
    "workspace": "codex-plugin",
    "createdBy": "context-steering"
  },
  "summary": {
    "currentGoal": [],
    "hardConstraints": [],
    "userPreferences": [],
    "keyDecisions": [],
    "discardedAssumptions": [],
    "nextSteps": [],
    "risksAndQuestions": []
  },
  "items": [
    {
      "id": "goal-1",
      "type": "currentGoal",
      "text": "Create a Codex marketplace-installable plugin spec for Context Steering.",
      "status": "kept",
      "priority": "high",
      "userEdited": false,
      "createdAt": "2026-06-09T13:30:00Z"
    }
  ],
  "restorePrompt": "Use this checkpoint as the steering context for the next turn..."
}
```

Allowed item statuses:

- `kept`
- `dropped`
- `edited`

Dropped items may stay in history for traceability, but they must not appear in `restorePrompt`.

## Checkpoint Markdown Model

The Markdown checkpoint mirrors the JSON in a human-readable format:

```md
# Context Steering Checkpoint

## Current Goal
- [keep] Create a Codex marketplace-installable plugin spec for Context Steering.

## Hard Constraints
- [keep] Must support Codex plugin marketplace installation.
- [keep] MVP cannot depend on host-level auto-compaction hooks.

## Discarded Assumptions
- [drop] The plugin can intercept Codex automatic compaction in MVP.

## Next Steps
- [keep] Turn this design into a written product and architecture spec.
```

The Markdown file is not the source of truth for automated restore unless the JSON file is missing or invalid.

## Recovery Flow

### Before Compaction

1. User triggers checkpoint generation.
2. Codex generates grouped summary candidates.
3. User reviews items in chat.
4. Plugin writes confirmed Markdown and JSON checkpoints.
5. Codex tells the user how to reload the checkpoint after compaction.

### After Compaction Or In A New Session

1. User asks Codex to load the latest Context Steering checkpoint.
2. Plugin reads `checkpoint.json`.
3. Codex restores the confirmed context from `restorePrompt`.
4. Codex states the restored goal, hard constraints, discarded assumptions, and next steps.
5. If the current user instruction conflicts with the checkpoint, the current instruction wins and Codex should suggest updating the checkpoint.

Priority order:

1. Latest user instruction in the current conversation.
2. Loaded Context Steering checkpoint.
3. Older chat history or automatic compaction summary.

## Future Host Hook Upgrade

The automatic hook path is a future upgrade, not an MVP requirement.

If Codex later exposes automatic compaction hooks, Context Steering can integrate with a host lifecycle similar to:

- `beforeContextCompaction`: host notifies the plugin that compaction is about to happen.
- `generateCompactionCandidates`: plugin asks the model to produce grouped summary candidates.
- `reviewCompactionCandidates`: host pauses and displays the review UI when the user enabled Context Steering.
- `afterCompactionReview`: host injects confirmed items into the next context summary.

In that future mode, the user can configure whether compaction pauses for review. If Context Steering is disabled, Codex should keep default automatic compaction behavior and optionally retain an audit record.

The MVP data model and review operations are designed so they can be reused by this future host-integrated mode.

## Risks

### Host Capability Risk

Codex does not currently expose automatic compaction hooks. The MVP must be described as manual checkpoint steering, not automatic compaction interception.

### Summary Quality Risk

The model may generate inaccurate candidate summaries. Edit support is required in the MVP so the user can correct misleading items before they become restore context.

### Priority Risk

Loaded checkpoints can become stale. The latest user instruction must always override checkpoint content.

### File Conflict Risk

Repeated checkpoint generation can overwrite useful prior steering context. The implementation should preserve history and make the active checkpoint explicit.

### Plugin Packaging Risk

If the plugin cannot pass Codex plugin validation or be installed from a marketplace entry, it fails the product requirement even if the workflow logic works.

## Test Strategy

### Plugin Validation

Verify `.codex-plugin/plugin.json` has valid required fields and that the marketplace entry can install `context-steering`.

### Schema Validation

Validate checkpoint JSON for required fields, allowed item types, allowed item statuses, and valid `restorePrompt` generation.

### Review Instruction Handling

Test keep, drop, edit, and mixed natural-language review commands.

### Restore Behavior

Given a checkpoint, verify Codex restores the current goal, hard constraints, key decisions, discarded assumptions, and next steps while excluding dropped items.

### Conflict Behavior

When the current user instruction contradicts a checkpoint, verify the current instruction wins and Codex recommends checkpoint update.

### Compaction Simulation

Simulate a compressed session by retaining only checkpoint files and minimal chat context. Verify the workflow can resume the original task direction from the checkpoint.

## Success Criteria

- A user can install the plugin through a Codex plugin marketplace entry.
- A user can generate a structured candidate summary from chat.
- A user can keep, drop, and edit candidate items in chat.
- The plugin writes Markdown and JSON checkpoint files.
- A later turn or new session can load the JSON checkpoint and restore the user-confirmed working direction.
- The design clearly separates the MVP from the future host-hook integration path.

## Open Implementation Decisions

- Whether to store checkpoints only in the active workspace or allow a global fallback location.
- Whether the plugin should keep a `latest.json` symlink or a small index manifest pointing to the active checkpoint.
- Whether initial implementation should include scripts only, or also an MCP server for more structured commands.
- Whether `Developer Tools` or `Productivity` is the better marketplace category.
