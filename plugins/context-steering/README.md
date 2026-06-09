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
