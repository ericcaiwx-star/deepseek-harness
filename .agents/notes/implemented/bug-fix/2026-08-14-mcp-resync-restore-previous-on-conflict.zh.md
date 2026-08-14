# Agent Note: 重新同步冲突后恢复上一世代 MCP 工具

Status: implemented

[English](2026-08-14-mcp-resync-restore-previous-on-conflict.md) | 中文

## Problem

`syncTools` 先拉取下一世代，再在注册新工具之前释放上一世代的注册。若外部工具已占用某个 `mcp__<serverName>__` 名称，这次替换会抛错，部分新集合会被回滚。上一世代为空时，该服务器最终零工具，这是预期的全有或全无结果。

之后的 `notifications/tools/list_changed` 重新同步使用同一次替换。因此在释放上一世代之后，冲突会丢掉会话中途仍在使用的工具集，并返回空 map。获取阶段失败本就会保留上一世代；替换阶段冲突却不会。

## Decision

成功的世代会记住生成其 disposer map 的 `ToolDefinition` map。替换失败后，`syncTools` 释放部分新集合，并把这些被记住的定义重新注册进同一个上一世代 disposer map。初次同步仍无可恢复内容，返回空 map。`registrationFailure: 'throw'` 先恢复再抛出，因此仍持有上一世代 map 的调用方会继续释放当前仍存活的世代。

[MCP 客户端命名冲突规则](../feature/2026-07-07-mcp-client-plugin.md#name-conflict-handling) 仍然回滚部分新世代，绝不保留混合集合。

## Alternatives considered

**等到新集合全部注册成功后再释放上一世代。** 否决，因为 `ctx.tools.register` 会拒绝重复的公开名称，成功的重新同步中重叠的名称必须先释放上一世代才能注册。

**恢复时返回新的 disposer map。** 否决，因为 `startConnection` 只在 `syncTools` resolve 时赋值 `disposers`。恢复后再 `throw` 会让连接持有已经触发过的 disposer，而恢复后的注册泄漏。

**保留冲突后清空的行为并写入文档。** 否决，因为 `list_changed` 通知不是加载时的配置错误。在会话中途清空该服务器的工具，比保留上一良好世代更严重，而后者已是获取阶段的策略。

## Consequences

重新同步撞上命名空间抢占时，上一良好工具保持可调用，抢占者保持注册。模型看不到该次失败世代中的新名称。下一次成功的同步或重连仍会替换已恢复的世代。`tests/mcp-client.spec.ts` 的单元覆盖固定初次同步的空回滚与重新同步恢复；获取阶段的保留行为不变。
