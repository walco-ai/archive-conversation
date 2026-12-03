import { contentBlock } from "./content-blocks.ts";
import type { Block, Message, Role, SourceFile } from "./types.ts";
import { collectReferences, isRecord, str } from "./types.ts";

export interface Boundary {
  readonly parent: string;
  readonly at: string | undefined;
}

export interface Parsed {
  messages: Message[];
  firstAt: string | undefined;
  title: string | undefined;
  uuids: Set<string>;
  boundaries: Boundary[];
  dropped: Map<string, number>;
}

interface State extends Parsed {
  lastAssistantId: string | undefined;
  bad: number;
}

/** What `parseOne` fills while it reads one transcript. */
export interface Sinks {
  readonly warnings: string[];
  readonly references: Set<string>;
  readonly published: Map<string, string>;
}

const UNREADABLE = Symbol("unreadable");

function decode(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return UNREADABLE;
  }
}

function toBlocks(content: unknown): Block[] {
  if (typeof content === "string") return content.trim() === "" ? [] : [{ kind: "text", text: content }];
  if (!Array.isArray(content)) return [];
  const blocks: Block[] = [];
  for (const item of content) {
    if (!isRecord(item)) continue;
    const block = contentBlock(item);
    if (block !== undefined) blocks.push(block);
    else if (item["type"] === "image" || item["type"] === "document") blocks.push({ kind: "attachment", name: String(item["type"]), archived: false });
  }
  return blocks;
}

function noteLink(record: Record<string, unknown>, published: Map<string, string>): void {
  const path = str(record["path"]);
  const url = str(record["frameUrl"]);
  if (path !== undefined && url !== undefined) published.set(url, path);
}

function noteBoundary(record: Record<string, unknown>, state: State): void {
  const parent = str(record["logicalParentUuid"]);
  if (parent !== undefined) state.boundaries.push({ parent, at: str(record["timestamp"]) });
}

function noteCompactSummary(record: Record<string, unknown>, state: State): void {
  const position = record["turnPosition"];
  const prompts = isRecord(position) ? position["promptIndex"] : undefined;
  const last = state.boundaries.at(-1);
  if (typeof prompts === "number" && last !== undefined) state.dropped.set(last.parent, prompts);
}

function noteTitle(type: unknown, record: Record<string, unknown>, state: State): void {
  if (type === "custom-title") state.title = str(record["customTitle"]) ?? state.title;
  if (type === "summary") state.title ??= str(record["summary"]);
}

function noteRecord(record: Record<string, unknown>, state: State, published: Map<string, string>): void {
  const type = record["type"];
  const uuid = str(record["uuid"]);
  if (uuid !== undefined) state.uuids.add(uuid);
  if (type === "frame-link") noteLink(record, published);
  if (type === "system" && record["subtype"] === "compact_boundary") noteBoundary(record, state);
  noteTitle(type, record, state);
  if (type === "user" && record["isCompactSummary"] === true) noteCompactSummary(record, state);
}

function isTurn(record: Record<string, unknown>): boolean {
  const type = record["type"];
  return (type === "user" || type === "assistant") && record["isMeta"] !== true && record["isSidechain"] !== true;
}

/** Folds the records of an assistant message split across lines into the message before it. */
function mergeIntoLast(state: State, id: string | undefined, blocks: Block[]): boolean {
  const last = state.messages.at(-1);
  if (last === undefined || last.role !== "assistant" || id === undefined || id !== state.lastAssistantId) return false;
  last.blocks.push(...blocks);
  return true;
}

function addTurn(record: Record<string, unknown>, state: State, references: Set<string>): void {
  const message = record["message"];
  if (!isRecord(message)) return;
  const blocks = toBlocks(message["content"]);
  if (blocks.length === 0) return;
  collectReferences(message["content"], references);
  const role: Role = record["type"] === "assistant" ? "assistant" : "user";
  const id = role === "assistant" ? str(message["id"]) : undefined;
  if (role === "assistant" && mergeIntoLast(state, id, blocks)) return;
  state.lastAssistantId = id;
  const timestamp = str(record["timestamp"]);
  const summary = role === "user" && record["isCompactSummary"] === true;
  state.messages.push(summary ? { role, timestamp, summary, blocks } : { role, timestamp, blocks });
}

/** Reads one transcript: its turns, its record ids, its compaction boundaries, its title. */
export function parseOne(file: SourceFile, sinks: Sinks): Parsed {
  const state: State = { messages: [], firstAt: undefined, title: undefined, uuids: new Set(), boundaries: [], dropped: new Map(), lastAssistantId: undefined, bad: 0 };
  for (const line of new TextDecoder().decode(file.data).split("\n")) {
    if (line.trim() === "") continue;
    const record = decode(line);
    if (record === UNREADABLE) state.bad += 1;
    if (!isRecord(record)) continue;
    noteRecord(record, state, sinks.published);
    if (isTurn(record)) addTurn(record, state, sinks.references);
  }
  if (state.bad > 0) sinks.warnings.push(`${file.name}: ${state.bad} unreadable line(s) skipped`);
  return { messages: state.messages, firstAt: state.messages[0]?.timestamp, title: state.title, uuids: state.uuids, boundaries: state.boundaries, dropped: state.dropped };
}
