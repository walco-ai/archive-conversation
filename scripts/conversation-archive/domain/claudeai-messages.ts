import { safePath } from "./artifacts.ts";
import { contentBlock } from "./content-blocks.ts";
import type { ArchivedFile, Block, Message } from "./types.ts";
import { collectReferences, isRecord, str } from "./types.ts";

/** What `readMessage` fills while it reads the messages of one conversation. */
export interface Sinks {
  readonly references: Set<string>;
  readonly attachments: ArchivedFile[];
  readonly warnings: string[];
}

function toBlocks(message: Record<string, unknown>): Block[] {
  const content = message["content"];
  if (!Array.isArray(content) || content.length === 0) {
    const text = str(message["text"]);
    return text === undefined || text.trim() === "" ? [] : [{ kind: "text", text }];
  }
  const blocks: Block[] = [];
  for (const item of content) {
    const block = isRecord(item) ? contentBlock(item) : undefined;
    if (block !== undefined) blocks.push(block);
  }
  return blocks;
}

function attachmentBlocks(raw: Record<string, unknown>, sinks: Sinks): Block[] {
  const blocks: Block[] = [];
  for (const attachment of Array.isArray(raw["attachments"]) ? raw["attachments"] : []) {
    if (!isRecord(attachment)) continue;
    const name = str(attachment["file_name"]) ?? `attachment-${sinks.attachments.length + 1}`;
    const text = str(attachment["extracted_content"]);
    if (text !== undefined) sinks.attachments.push({ path: safePath(name), content: text, origin: "attachment (extracted text)" });
    blocks.push({ kind: "attachment", name, archived: text !== undefined });
  }
  return blocks;
}

function fileBlocks(raw: Record<string, unknown>, sinks: Sinks): Block[] {
  const blocks: Block[] = [];
  for (const file of Array.isArray(raw["files"]) ? raw["files"] : []) {
    const name = isRecord(file) ? (str(file["file_name"]) ?? "file") : "file";
    blocks.push({ kind: "attachment", name, archived: false });
    sinks.warnings.push(`${name}: uploaded file not included in the export; add it with --include`);
  }
  return blocks;
}

/** Reads one chat message of the export; undefined when it holds nothing to keep. */
export function readMessage(raw: Record<string, unknown>, sinks: Sinks): Message | undefined {
  const blocks = toBlocks(raw);
  collectReferences(raw["content"] ?? raw["text"], sinks.references);
  blocks.push(...attachmentBlocks(raw, sinks), ...fileBlocks(raw, sinks));
  if (blocks.length === 0) return undefined;
  return { role: raw["sender"] === "human" ? "user" : "assistant", timestamp: str(raw["created_at"]), blocks };
}
