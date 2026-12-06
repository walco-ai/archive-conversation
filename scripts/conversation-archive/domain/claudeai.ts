/**
 * claude.ai data exports: `conversations.json` holds an array of conversations, each with
 * `chat_messages` whose `content` blocks carry text, thinking, and tool calls. Artifacts are
 * rebuilt by replaying the `artifacts` tool (create, update, rewrite) and the file tools
 * (`create_file`, `str_replace`).
 */
import { ArtifactStore } from "./artifacts.ts";
import { replay } from "./claudeai-artifacts.ts";
import { readMessage } from "./claudeai-messages.ts";
import { failedCalls } from "./tool-results.ts";
import type { ArchivedFile, Conversation, Message } from "./types.ts";
import { isRecord, SourceError, str } from "./types.ts";

export interface ConversationSummary {
  readonly uuid: string;
  readonly name: string;
  readonly updatedAt: string;
  readonly messages: number;
}

/** Accepts the export's array, a single conversation object, or `{ conversations: [...] }`. */
export function conversationsOf(json: unknown): Record<string, unknown>[] {
  const list = Array.isArray(json) ? json : isRecord(json) && Array.isArray(json["conversations"]) ? json["conversations"] : [json];
  const conversations = list.filter((c): c is Record<string, unknown> => isRecord(c) && Array.isArray(c["chat_messages"]));
  if (conversations.length === 0) throw new SourceError("no claude.ai conversation (an object with chat_messages) found");
  return conversations;
}

export function summarize(conversations: readonly Record<string, unknown>[]): ConversationSummary[] {
  return conversations
    .map((c) => ({
      uuid: str(c["uuid"]) ?? "",
      name: str(c["name"]) ?? "",
      updatedAt: str(c["updated_at"]) ?? "",
      messages: Array.isArray(c["chat_messages"]) ? c["chat_messages"].length : 0,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function matching(conversations: readonly Record<string, unknown>[], selector: string): Record<string, unknown>[] {
  const exact = conversations.filter((c) => str(c["uuid"]) === selector);
  if (exact.length > 0) return exact;
  const needle = selector.toLowerCase();
  return conversations.filter((c) => (str(c["uuid"]) ?? "").startsWith(selector) || (str(c["name"]) ?? "").toLowerCase().includes(needle));
}

/** Picks one conversation by uuid, uuid prefix, or case-insensitive name substring. */
export function select(conversations: readonly Record<string, unknown>[], selector: string | undefined): Record<string, unknown> {
  if (selector === undefined) {
    const only = conversations[0];
    if (conversations.length === 1 && only !== undefined) return only;
    throw new SourceError(`the export holds ${conversations.length} conversations; choose one with --conversation (run "list" to see them)`);
  }
  const matches = matching(conversations, selector);
  const match = matches[0];
  if (matches.length === 1 && match !== undefined) return match;
  if (matches.length === 0) throw new SourceError(`no conversation matches "${selector}"`);
  const names = summarize(matches).map((s) => `  ${s.uuid}  ${s.name}`).join("\n");
  throw new SourceError(`"${selector}" matches ${matches.length} conversations; use the uuid:\n${names}`);
}

function replayAll(messages: readonly Message[], store: ArtifactStore): void {
  const keys = new Map<string, string>();
  const failed = failedCalls(messages);
  for (const message of messages) {
    for (const block of message.blocks) {
      if (block.kind === "tool_call" && (block.id === "" || !failed.has(block.id))) replay(block, store, keys);
    }
  }
}

function readMessages(conversation: Record<string, unknown>, sinks: Parameters<typeof readMessage>[1]): Message[] {
  const chat = Array.isArray(conversation["chat_messages"]) ? conversation["chat_messages"] : [];
  const messages: Message[] = [];
  for (const raw of chat) {
    const message = isRecord(raw) ? readMessage(raw, sinks) : undefined;
    if (message !== undefined) messages.push(message);
  }
  return messages;
}

function titleOf(conversation: Record<string, unknown>): string {
  return str(conversation["name"])?.trim() || "conversation";
}

export function parseConversation(conversation: Record<string, unknown>): Conversation {
  const sinks = { references: new Set<string>(), attachments: [] as ArchivedFile[], warnings: [] as string[] };
  const messages = readMessages(conversation, sinks);
  if (messages.length === 0) throw new SourceError("the conversation holds no messages");
  const store = new ArtifactStore();
  replayAll(messages, store);
  const artifacts = store.finish(null);
  return {
    title: titleOf(conversation),
    kind: "claude-ai-export",
    startedAt: str(conversation["created_at"]) ?? messages[0]?.timestamp,
    endedAt: str(conversation["updated_at"]) ?? messages.at(-1)?.timestamp,
    messages,
    artifacts,
    attachments: sinks.attachments,
    raw: [{ path: "conversation.json", content: JSON.stringify(conversation, null, 2), origin: "source" }],
    references: [...sinks.references],
    published: {},
    gaps: [],
    warnings: [...sinks.warnings, ...store.warnings],
  };
}
