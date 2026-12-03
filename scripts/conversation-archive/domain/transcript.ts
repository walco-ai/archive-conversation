/**
 * Claude Code transcripts: JSON Lines written by Claude Code and by the desktop app's agent
 * sessions (Code and Cowork). One record per line; conversation turns are the `user` and
 * `assistant` records, and an assistant message is often split across several records that
 * share `message.id`.
 */
import { ArtifactStore } from "./artifacts.ts";
import type { DiskReader } from "./artifacts.ts";
import { replayFileTools } from "./file-tools.ts";
import { parseOne } from "./transcript-file.ts";
import type { Parsed } from "./transcript-file.ts";
import type { Conversation, Message, SourceFile } from "./types.ts";
import { isRecord, SourceError, str } from "./types.ts";

/**
 * The record ids a transcript holds and the ids its compactions point back to. A compaction
 * boundary names the last turn before it (`logicalParentUuid`); when no transcript holds that
 * id, the turns before the compaction are gone from the source.
 */
export function linkage(data: Uint8Array): { uuids: Set<string>; parents: Set<string> } {
  const uuids = new Set<string>();
  const parents = new Set<string>();
  for (const line of new TextDecoder().decode(data).split("\n")) {
    if (line.trim() === "") continue;
    try {
      const record: unknown = JSON.parse(line);
      if (!isRecord(record)) continue;
      const uuid = str(record["uuid"]);
      if (uuid !== undefined) uuids.add(uuid);
      const parent = str(record["logicalParentUuid"]);
      if (parent !== undefined && record["subtype"] === "compact_boundary") parents.add(parent);
    } catch {
      continue;
    }
  }
  return { uuids, parents };
}

/** True when a file name is a subagent transcript rather than a main conversation. */
export function isSubagentTranscript(name: string): boolean {
  return /(^|\/)subagents\//.test(name) || /(^|\/)agent-[^/]*\.jsonl$/.test(name);
}

function compactionGaps(parsed: readonly Parsed[]): string[] {
  const known = new Set(parsed.flatMap((p) => [...p.uuids]));
  const gaps: string[] = [];
  for (const p of parsed) {
    for (const boundary of p.boundaries) {
      if (known.has(boundary.parent)) continue;
      const prompts = p.dropped.get(boundary.parent);
      const when = boundary.at !== undefined ? ` on ${boundary.at}` : "";
      const lost = prompts !== undefined ? `the ${prompts} earlier user prompts and their replies are` : "the earlier turns are";
      gaps.push(`compacted${when}: ${lost} not in the transcript, only the summary written at compaction`);
    }
  }
  return gaps;
}

/** Parses the transcripts of one conversation; `disk` recovers a file the session edited but never wrote in full. */
export function parseTranscripts(files: readonly SourceFile[], disk: DiskReader | null): Conversation {
  const main = files.filter((f) => !isSubagentTranscript(f.name));
  if (main.length === 0) throw new SourceError("no main transcript found (only subagent transcripts)");
  const sinks = { warnings: [] as string[], references: new Set<string>(), published: new Map<string, string>() };
  const parsed = main.map((f) => parseOne(f, sinks)).sort((a, b) => (a.firstAt ?? "").localeCompare(b.firstAt ?? ""));
  const messages = parsed.flatMap((p) => p.messages);
  const gaps = compactionGaps(parsed);
  if (messages.length === 0) throw new SourceError("the transcript holds no conversation messages");
  const store = new ArtifactStore();
  replayFileTools(messages, store);
  const artifacts = store.finish(disk);
  const warnings = [...sinks.warnings, ...store.warnings];
  const subagents = files.length - main.length;
  if (subagents > 0) warnings.push(`${subagents} subagent transcript(s) kept in raw/ only, not rendered`);
  return {
    title: parsed.find((p) => p.title !== undefined)?.title ?? firstLine(messages),
    kind: "claude-code-transcript",
    startedAt: messages.find((m) => m.timestamp !== undefined)?.timestamp,
    endedAt: messages.findLast((m) => m.timestamp !== undefined)?.timestamp,
    messages,
    artifacts,
    attachments: [],
    raw: files.map((f) => ({ path: f.name, content: f.data, origin: "source" })),
    references: [...sinks.references],
    published: Object.fromEntries(sinks.published),
    gaps,
    warnings,
  };
}

function firstLine(messages: readonly Message[]): string {
  for (const message of messages) {
    if (message.role !== "user" || message.summary === true) continue;
    for (const block of message.blocks) {
      if (block.kind === "text") return block.text.trim().split("\n")[0]?.slice(0, 80) ?? "conversation";
    }
  }
  return "conversation";
}
