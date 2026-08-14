# Agent Note: Restore the previous MCP tool generation after a re-sync conflict

Status: implemented

English | [中文](2026-08-14-mcp-resync-restore-previous-on-conflict.zh.md)

## Problem

`syncTools` fetches the next generation, then disposes the previous registrations before registering the new ones. A foreign tool that already occupies an `mcp__<serverName>__` name makes that swap throw. The partial new set is rolled back. When the previous generation was empty, ending with zero tools from this server is the intended all-or-nothing outcome.

A later `notifications/tools/list_changed` re-sync uses the same swap. After dispose-previous, a conflict therefore dropped a live mid-session toolset and returned an empty map. Fetch-phase failure already kept the previous generation; swap-phase conflict did not.

## Decision

A successful generation remembers the `ToolDefinition` map that produced its disposer map. After a failed swap, `syncTools` disposes the partial new set and re-registers those remembered definitions into the same previous disposer map. An initial sync still has nothing to restore and returns empty. `registrationFailure: 'throw'` restores first, then throws, so a caller that still holds the previous map continues to dispose the live generation.

The [MCP client naming conflict rule](../feature/2026-07-07-mcp-client-plugin.md#name-conflict-handling) still rolls back a partial new generation and never keeps a mixed set.

## Alternatives considered

**Keep the previous generation registered until the new set is fully registered.** Rejected because `ctx.tools.register` rejects a duplicate public name, so the overlapping names in a successful re-sync cannot register until the previous generation is disposed.

**Return a new disposer map on restore.** Rejected because `startConnection` assigns `disposers` only when `syncTools` resolves. A `throw` after restore would leave the connection holding already-fired disposers while the restored registrations leaked.

**Leave the empty-after-conflict behavior and document it.** Rejected because a `list_changed` notification is not a load-time configuration error. Emptying the server's tools mid-session is a larger failure than keeping the last good generation, which is already the fetch-phase policy.

## Consequences

A re-sync that hits a namespace squat keeps the last good tools callable and leaves the squatter registered. The model does not see the new names from that failed generation. The next successful sync or reconnect still replaces the restored generation. Unit coverage in `tests/mcp-client.spec.ts` pins initial-sync empty rollback and re-sync restore; fetch-phase retention is unchanged.
