import type { ArtifactStore } from "./artifacts.ts";
import { failedCalls } from "./tool-results.ts";
import type { Message } from "./types.ts";
import { isRecord, str } from "./types.ts";

function applyEdit(store: ArtifactStore, path: string, edit: Record<string, unknown>, origin: string): void {
  const oldText = str(edit["old_string"]);
  const newText = str(edit["new_string"]);
  if (oldText === undefined || newText === undefined) return;
  store.replace(path, { oldText, newText, all: edit["replace_all"] === true }, origin);
}

function replayCall(store: ArtifactStore, name: string, path: string, input: Record<string, unknown>): void {
  const origin = `tool ${name}`;
  if (name === "Write") {
    const content = str(input["content"]);
    if (content !== undefined) store.write(path, content, origin);
  } else if (name === "Edit") {
    applyEdit(store, path, input, origin);
  } else if (name === "MultiEdit" && Array.isArray(input["edits"])) {
    for (const edit of input["edits"]) if (isRecord(edit)) applyEdit(store, path, edit, origin);
  }
}

/** Replays the Write, Edit and MultiEdit calls that succeeded, in order, into the store. */
export function replayFileTools(messages: readonly Message[], store: ArtifactStore): void {
  const failed = failedCalls(messages);
  for (const block of messages.flatMap((m) => m.blocks)) {
    if (block.kind !== "tool_call" || failed.has(block.id) || !isRecord(block.input)) continue;
    const path = str(block.input["file_path"]);
    if (path !== undefined) replayCall(store, block.name, path, block.input);
  }
}
