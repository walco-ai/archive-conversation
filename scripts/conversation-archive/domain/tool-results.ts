import type { Message } from "./types.ts";
import { isRecord, str } from "./types.ts";

/** Flattens a tool result to text; non-text parts are named, not inlined. */
export function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return content === undefined ? "" : JSON.stringify(content);
  return content
    .map((part) => {
      if (!isRecord(part)) return "";
      const text = str(part["text"]);
      if (text !== undefined) return text;
      return `[${String(part["type"])}]`;
    })
    .join("\n");
}

/** Collects the ids of tool calls whose result was an error: those calls changed nothing. */
export function failedCalls(messages: readonly Message[]): Set<string> {
  const failed = new Set<string>();
  for (const message of messages) {
    for (const block of message.blocks) if (block.kind === "tool_result" && block.isError) failed.add(block.id);
  }
  return failed;
}
