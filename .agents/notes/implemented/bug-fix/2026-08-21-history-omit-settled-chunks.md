# Agent Note: Omit settled streaming chunks from session.history pages

Status: implemented

English | [中文](2026-08-21-history-omit-settled-chunks.zh.md)

## Problem

`session.history` pages by append-origin `user/message` and `assistant/message` count, then returns every raw event in that cut. A production assistant message lists its `assistant/chunk` seqs in `sourceEventSeqs`, so the cut includes the entire token stream. One coding turn can add thousands of chunks. A 50-message (or even 20-message) tail page then becomes tens of thousands of events and multiple megabytes. The Web client `session.open` awaits that page before flipping `openState` to `open`; while the request is in flight, live `session/event` frames buffer and the transcript looks frozen even though `session.prompt` already completed on the host.

## Decision

`historyPage` still cuts on message boundaries (compaction `sourceEventSeqs` grouping unchanged) and then omits interior `assistant/chunk` events whose append-origin `assistant/message` is already on the page. The conversation assembler rebuilds a settled step from that message. An in-progress step has no final message yet, so its chunks stay. The first and last events of the raw cut stay even when they are chunks, so the client's `beforeSeq` (`events[0].seq`) and live tail-seq gap check still name the same raw range. Live mux frames are unchanged: streaming still delivers every chunk.

## Alternatives considered

**Cap the page by event count or byte size.** Rejected because a byte or event ceiling can split a message group and separate a `compaction/summary` from the replacement that cites it. The existing cut already owns that invariant.

**Add `fromSeq` / `toSeq` on the history response and drop every settled chunk, including the range ends.** Deferred: it is the cleaner long-term watermark, but it changes the wire schema and every client. Keeping the raw-cut ends preserves today's `beforeSeq` contract.

**Have the client fold packed `text-chunks` rows instead of decoded events.** Rejected because `session.history` already serves decoded `SessionEvent`s (storage packing is a persistence layout). Changing the wire to packed rows would require a new client decoder and would still ship the full token text of settled turns that `assistant/message` already carries.

**Leave history complete and only raise client timeouts.** Rejected because the payload remains multi-megabyte on a high-latency path; a longer wait does not make `doOpen` finish folding thousands of redundant chunks.

## Consequences

Opening a long coding session loads the same settled assistant text from `assistant/message` without the streaming prefix. `loadOlder` using the first served seq still walks the previous raw cut and does not re-ship omitted interior chunks of the current group. A history page is no longer a fully contiguous event list; Conversation Definitions see only the events they receive, which is enough for settled and in-progress assistant steps. Export and persistence are unchanged. Unit coverage in `api-proxy-view.spec.ts` pins settled omission, in-progress retention, the raw-cut head chunk, and the 128-source provenance page serving `[firstChunk, message]`. An assembled Web snapshot of a multi-thousand-chunk session is not in the snapshot harness; existing paged-history snapshots still assert message-level transcript text.
