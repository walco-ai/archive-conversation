import type { Reference } from "./manifest.ts";
import type { Block, Conversation, Message } from "./types.ts";

const LIMIT = 4000;

function fence(text: string, info = ""): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const marks = "`".repeat(longest + 1);
  return `${marks}${info}\n${text.replace(/\n$/, "")}\n${marks}`;
}

function clip(text: string): string {
  if (text.length <= LIMIT) return text;
  return `${text.slice(0, LIMIT)}\n[... ${text.length - LIMIT} more characters, see conversation.json]`;
}

const LABEL_KEYS = ["file_path", "path", "command", "url", "title", "description", "query"];

function toolLabel(name: string, input: unknown): string {
  if (typeof input !== "object" || input === null) return name;
  const record = input as Record<string, unknown>;
  for (const key of LABEL_KEYS) {
    const value = record[key];
    if (typeof value === "string") return `${name}: ${value.split("\n")[0]?.slice(0, 100) ?? ""}`;
  }
  return name;
}

function renderBlock(block: Block): string | undefined {
  switch (block.kind) {
    case "text":
      return block.text.trim();
    case "thinking":
      return undefined;
    case "tool_call":
      return `<details><summary>Tool call · ${escapeHtml(toolLabel(block.name, block.input))}</summary>\n\n${fence(clip(JSON.stringify(block.input, null, 2) ?? ""), "json")}\n\n</details>`;
    case "tool_result":
      return `<details><summary>${block.isError ? "Tool error" : "Tool result"}</summary>\n\n${fence(clip(block.content))}\n\n</details>`;
    case "attachment":
      return `*Attachment: ${block.name}${block.archived ? " (in attachments/)" : " (not in the archive)"}*`;
  }
}

function escapeHtml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function headerLines(conversation: Conversation, references: readonly Reference[]): string[] {
  const lines: string[] = [`# ${conversation.title}`, ""];
  lines.push(`- Source: ${conversation.kind}`);
  if (conversation.startedAt !== undefined) lines.push(`- Period: ${conversation.startedAt} to ${conversation.endedAt ?? "?"}`);
  lines.push(`- Messages: ${conversation.messages.length}`);
  if (conversation.artifacts.length > 0) {
    lines.push("- Artifacts (last version, in artifacts/):");
    for (const artifact of conversation.artifacts) lines.push(`  - \`${artifact.path}\``);
  }
  if (conversation.gaps.length > 0) {
    lines.push("- Incomplete:");
    for (const gap of conversation.gaps) lines.push(`  - ${gap}`);
  }
  if (references.length > 0) {
    lines.push("- Published artifacts and documents referenced:");
    for (const r of references) lines.push(`  - ${r.url}${r.archived !== null ? ` (in \`${r.archived}\`)` : " (not in the archive)"}`);
  }
  lines.push("");
  return lines;
}

function roleLabel(message: Message): string {
  if (message.summary === true) return "Summary of earlier turns (written at compaction)";
  return message.role === "user" ? "User" : "Assistant";
}

function messageLines(message: Message): string[] {
  const parts = message.blocks.map(renderBlock).filter((p): p is string => p !== undefined && p !== "");
  if (parts.length === 0) return [];
  const lines: string[] = [];
  if (!message.blocks.every((b) => b.kind === "tool_result")) {
    const at = message.timestamp !== undefined ? ` · ${message.timestamp}` : "";
    lines.push("---", "", `## ${roleLabel(message)}${at}`, "");
  }
  for (const part of parts) lines.push(part, "");
  return lines;
}

/** Renders the conversation as Markdown for a human or an agent to read in order. */
export function renderMarkdown(conversation: Conversation, references: readonly Reference[] = conversation.references.map((url) => ({ url, archived: null }))): string {
  const lines = [...headerLines(conversation, references), ...conversation.messages.flatMap(messageLines)];
  return `${lines.join("\n").trimEnd()}\n`;
}
