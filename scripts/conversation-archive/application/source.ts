import { basename, extname } from "node:path";
import { conversationsOf, parseConversation, select } from "../domain/claudeai.ts";
import { parseTranscripts } from "../domain/transcript.ts";
import type { Conversation, SourceFile } from "../domain/types.ts";
import { collectReferences, SourceError } from "../domain/types.ts";
import { withPredecessors } from "./predecessors.ts";
import type { SourceFiles } from "./ports.ts";

const decode = (data: Uint8Array): string => new TextDecoder().decode(data);
const utf8 = (data: Uint8Array): string => Buffer.from(data).toString("utf8");

function readSet(path: string, disk: SourceFiles): SourceFile[] {
  return disk.isDirectory(path) ? disk.tree(path) : disk.unzip(disk.read(path));
}

function isExport(file: SourceFile): boolean {
  return basename(file.name) === "conversations.json";
}

/** Loads a list of conversations held by a claude.ai export, for the `list` command. */
export function loadExport(path: string, disk: SourceFiles): Record<string, unknown>[] {
  if (path.toLowerCase().endsWith(".json")) return conversationsOf(JSON.parse(utf8(disk.read(path))));
  const exported = readSet(path, disk).find(isExport);
  if (exported === undefined) throw new SourceError(`${path} holds no conversations.json`);
  return conversationsOf(JSON.parse(decode(exported.data)));
}

/** What the user chose beyond the path of the source. */
export interface SourceChoice {
  readonly selector: string | undefined;
  readonly title: string | undefined;
  readonly reconstructed: boolean;
}

const TEXT_EXTENSIONS = [".md", ".markdown", ".txt"];

/** A folder or a zip: a claude.ai export when it holds `conversations.json`, otherwise its transcripts. */
function loadSet(path: string, choice: SourceChoice, disk: SourceFiles): Conversation {
  const name = basename(path);
  const isDir = disk.isDirectory(path);
  if (!isDir && !path.toLowerCase().endsWith(".zip")) throw new SourceError(`unsupported source ${name}: expected .jsonl, .json, .md, .txt, .zip or a folder`);
  const files = readSet(path, disk);
  const exported = files.find(isExport);
  if (exported !== undefined) return parseConversation(select(conversationsOf(JSON.parse(decode(exported.data))), choice.selector));
  const transcripts = files.filter((f) => extname(f.name) === ".jsonl");
  if (transcripts.length === 0) throw new SourceError(`${name} holds neither conversations.json nor any .jsonl transcript`);
  return parseTranscripts(transcripts, isDir ? disk.readIfPresent : null);
}

/**
 * Detects the source shape and parses it:
 * - `.jsonl`: one Claude Code transcript, plus the transcripts next to it that hold the turns
 *   its compactions point back to;
 * - `.json`: a claude.ai export or a single conversation from it;
 * - `.md` / `.txt`: a conversation pasted as text, or reconstructed by the assistant, kept verbatim;
 * - directory or `.zip`: a claude.ai export when it holds `conversations.json`, otherwise the
 *   Claude Code transcripts (`*.jsonl`) it holds, such as an app session export.
 */
export function loadSource(path: string, choice: SourceChoice, disk: SourceFiles): Conversation {
  const lower = path.toLowerCase();
  if (lower.endsWith(".jsonl")) return parseTranscripts(withPredecessors(path, disk), disk.readIfPresent);
  if (lower.endsWith(".json")) return parseConversation(select(conversationsOf(JSON.parse(utf8(disk.read(path)))), choice.selector));
  if (TEXT_EXTENSIONS.some((ext) => lower.endsWith(ext))) return pasted(path, choice, utf8(disk.read(path)));
  return loadSet(path, choice, disk);
}

function pasted(path: string, choice: SourceChoice, text: string): Conversation {
  const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.trim();
  const references = new Set<string>();
  collectReferences(text, references);
  return {
    title: choice.title ?? heading ?? basename(path, extname(path)),
    kind: choice.reconstructed ? "reconstructed" : "markdown",
    messages: [],
    artifacts: [],
    attachments: [],
    raw: [{ path: basename(path), content: text, origin: "source" }],
    references: [...references],
    published: {},
    gaps: [],
    warnings: [
      choice.reconstructed
        ? "reconstructed: written by the assistant from its own context, not read from a transcript; turns lost to context compaction are missing"
        : "pasted text: kept verbatim as conversation.md; roles and artifacts are not parsed",
    ],
  };
}
