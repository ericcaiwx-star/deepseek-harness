# Agent Note: 从 session.history 页去掉已完成步骤的流式分片

Status: implemented

[English](2026-08-21-history-omit-settled-chunks.md) | 中文

## Problem

`session.history` 按追加来源的 `user/message` 与 `assistant/message` 计数分页，然后返回该裁切内的全部原始事件。生产环境的 assistant 消息会在 `sourceEventSeqs` 列出其 `assistant/chunk` seq，因此裁切包含整段 token 流。一次编程回合可以产生数千条分片。于是 50 条（甚至 20 条）消息的尾页会变成数万个事件、数兆字节。Web 客户端的 `session.open` 要等该页返回才把 `openState` 翻成 `open`；请求进行期间实时 `session/event` 帧被缓冲，转录看起来冻结，而宿主上的 `session.prompt` 其实已经完成。

## Decision

`historyPage` 仍按消息边界裁切（compaction 的 `sourceEventSeqs` 分组不变），随后去掉其追加来源 `assistant/message` 已在本页上的内部 `assistant/chunk` 事件。会话组装器从该消息重建已完成步骤。尚未完成的步骤还没有最终消息，其分片全部保留。原始裁切的首尾事件即使是分片也会保留，因此客户端的 `beforeSeq`（`events[0].seq`）与实时尾 seq 缺口检查仍指向同一原始区间。实时 mux 帧不变：流式输出仍投递每一条分片。

## Alternatives considered

**按事件条数或字节数限制页大小。** 拒绝，因为条数或字节上限可能切断消息组，并把 `compaction/summary` 与引用它的替换拆到不同页。现有裁切已经负责这条不变量。

**在 history 响应上增加 `fromSeq` / `toSeq`，并去掉包括区间两端在内的全部已完成分片。** 暂缓：这是更干净的长期水位线，但会改协议 schema 和每一个客户端。保留原始裁切两端可以维持今天的 `beforeSeq` 约定。

**让客户端折叠打包的 `text-chunks` 行，而不是解码后的事件。** 拒绝，因为 `session.history` 已经送达解码后的 `SessionEvent`（存储打包只是持久化布局）。把打包行放到协议上需要新的客户端解码器，而且仍会把已完成回合的全部 token 文本再传一遍——`assistant/message` 已经带有这些文本。

**保持完整历史，只加长客户端超时。** 拒绝，因为高延迟路径上的载荷仍是数兆字节；更长的等待并不能让 `doOpen` 更快折完数千条冗余分片。

## Consequences

打开很长的编程会话时，已完成 assistant 文本来自 `assistant/message`，不再附带流式前缀。用首个送达 seq 做 `loadOlder` 仍会走上一段原始裁切，且不会把当前组已省略的内部分片再送一遍。history 页不再是完全连续的事件列表；会话定义只看到它们收到的事件，这对已完成和进行中的 assistant 步骤已经足够。导出与持久化不变。`api-proxy-view.spec.ts` 的单元覆盖固定了已完成省略、进行中保留、原始裁切首部分片，以及 128 条 provenance 页送达 `[firstChunk, message]`。快照套件里没有「数千条分片会话」的组装 Web snapshot；现有分页历史 snapshot 仍断言消息级转录文本。
