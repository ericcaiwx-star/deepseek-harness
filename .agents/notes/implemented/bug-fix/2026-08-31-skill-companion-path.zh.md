# Agent Note: Load skill companion files through `skill`

Status: implemented

[English](2026-08-31-skill-companion-path.md) | 中文

## Problem

`skill({ name })` 只返回 SKILL.md 和目录 `resourceBase` 提示。模型可见的 `read` 与 shell `cat` 相对会话 cwd 解析，而不是该 skill 根目录。Code Mode 会隐藏原生 `read`，于是 skill 里写的 `references/` 或 `modules/` 会被当成工作区路径读空，模型再编造缺失文件。

同一类问题在 OpenClaw 里是 `skills.read(name, path)`，现场会话则会出现对工作区 `cat` skill 相对配套文件。

## Decision

现有 `skill` 工具接受可选的相对 `path`。省略时仍加载 SKILL.md。传入路径时，在 `realpath` 之后读取该 skill 目录 `resourceBase` 下的一个常规文件，`renderSkillContent` 输出 `path` 属性与 `<skill_file>`。渲染器读取 `companionPath` 而不是 `SkillDefinition.path`，因为后者是磁盘上的 SKILL.md 路径，而 `/name` 注入会传入完整定义。目录提示要求模型用该相对路径再次调用 `skill`，不要对会话工作区 read 或 cat。目录增加一句：随后用同一名称加相对 `path` 调用 `skill`，会加载该 skill 目录下的一个文件。

约束会拒绝空路径、绝对路径、`..`、缺失文件、目录、离开 skill 根的符号链接或硬链接、超过 `companionMaxBytes`（默认 `256000`）的文件，以及 URL、不透明或缺失目录 base 上的任何 `path`。`/name` 用户手势仍只注入 SKILL.md。

## Alternatives considered

**让 `read` 相对最近加载的 skill 根解析。** 工作区 `read` 仍是会话 cwd 工具。重载它会让普通项目读取依赖隐藏的 skill 状态，而且 Code Mode 下原生 `read` 被隐藏，问题仍在。

**照抄 OpenClaw 的 `skills.read(name, path)` 做成第二个工具。** 新名字会拆开目录，现有 `skill` 提示仍指向模型已经拥有的工具。扩展 `skill` 只保留一个加载器。

**在首次加载时枚举 skill 目录。** 整棵树很吃 token，模型真正要用的文件仍需要一次受约束读取。一个可选 path 就是这次读取。

## Consequences

模型可以加载 skill 相对的配套文件，而不必碰会话工作区。URL 与不透明 skill 仍只提供提示。配套文件有字节上限；SKILL.md 没有。引用旧目录提示或 `skill` schema 的快照与目录必须随本次变更刷新。
