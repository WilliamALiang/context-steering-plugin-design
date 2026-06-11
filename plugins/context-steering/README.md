# Context Steering

Context Steering is a Codex plugin for long development sessions. It lets users create a manual, user-reviewed checkpoint of what Codex should remember after context compression.

## What It Does

- Generates grouped checkpoint candidates in chat.
- Lets the user keep, drop, or edit candidate items.
- Writes the confirmed checkpoint to Markdown and JSON.
- Loads the latest checkpoint when the user asks after compaction or in a new session.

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

Dropped items are retained locally in the checkpoint files and history for audit, but they are excluded from the generated summary and restore prompt.

## Install From This Repository

From the repository root, add the repo-local marketplace:

```bash
codex plugin marketplace add .
codex plugin add context-steering@context-steering-local
```

Start a new Codex thread after installing so the skill is loaded.

## Local Development Update

After changing the plugin, update its Codex cachebuster and reinstall:

Adjust the helper path if your Codex skills live somewhere else.

```bash
python3 ~/.codex/skills/.system/plugin-creator/scripts/update_plugin_cachebuster.py plugins/context-steering
codex plugin add context-steering@context-steering-local
```

Start a new Codex thread after reinstalling.

## Manual Script Test

Save this JSON as `/tmp/context-steering-input.json`:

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
