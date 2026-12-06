import { resultText } from "./tool-results.ts";
import type { Block } from "./types.ts";
import { str } from "./types.ts";

function textual(kind: "text" | "thinking", value: unknown): Block | undefined {
  const text = str(value);
  return text !== undefined && text.trim() !== "" ? { kind, text } : undefined;
}

/** The block of one content item that both transcript formats share; undefined for any other item. */
export function contentBlock(item: Record<string, unknown>): Block | undefined {
  switch (item["type"]) {
    case "text":
      return textual("text", item["text"]);
    case "thinking":
      return textual("thinking", item["thinking"]);
    case "tool_use":
      return { kind: "tool_call", id: str(item["id"]) ?? "", name: str(item["name"]) ?? "unknown", input: item["input"] };
    case "tool_result":
      return { kind: "tool_result", id: str(item["tool_use_id"]) ?? "", content: resultText(item["content"]), isError: item["is_error"] === true };
    default:
      return undefined;
  }
}
