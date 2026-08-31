# Agent Note: Load skill companion files through `skill`

Status: implemented

English | [中文](2026-08-31-skill-companion-path.zh.md)

## Problem

`skill({ name })` returns SKILL.md plus a directory `resourceBase` hint. The model-visible `read` tool and shell `cat` resolve against the session cwd, not that skill root. Code Mode hides native `read`, so a skill that names `references/` or `modules/` is followed by a workspace-relative read that returns empty, and the model invents the missing file.

The same class appears as OpenClaw `skills.read(name, path)` and in field sessions that `cat` skill-relative companions against the workspace.

## Decision

The existing `skill` tool accepts an optional relative `path`. Omitting it still loads SKILL.md. A supplied path reads one regular file under that skill's directory `resourceBase` after `realpath`, and `renderSkillContent` emits a `path` attribute plus `<skill_file>`. The renderer takes `companionPath`, not `SkillDefinition.path`, because the latter is the on-disk SKILL.md path and a `/name` injection passes the full definition. The directory hint tells the model to call `skill` again with that relative path and not to read or cat it against the session workspace. The catalog adds one sentence that a later `skill` call with the same name and a relative `path` loads one file under that skill directory.

Containment rejects an empty, absolute, or `..` path, a missing file, a directory, a symlink or hardlink that leaves the skill root, a file larger than `companionMaxBytes` (default `256000`), and any `path` on a URL, opaque, or missing directory base. A `/name` user gesture still injects SKILL.md only.

## Alternatives considered

**Teach `read` to resolve against the last loaded skill root.** Workspace `read` stays a session-cwd tool. Overloading it would make ordinary project reads depend on hidden skill state and would still fail in Code Mode, where native `read` is hidden.

**Copy OpenClaw `skills.read(name, path)` as a second tool.** A new name splits the catalog and leaves the existing `skill` hint pointing at a tool the model already has. Extending `skill` keeps one loader.

**Enumerate the skill directory in the first load.** Full trees are token-heavy and still need a contained fetch for the file the model actually uses. One optional path is the fetch.

## Consequences

Models can load a skill-relative companion without touching the session workspace. URL and opaque skills remain hint-only. Companion bytes are capped; SKILL.md is not. Snapshot and catalog text that quoted the old directory hint or the `skill` schema must refresh with this change.
