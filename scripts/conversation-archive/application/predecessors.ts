import { basename } from "node:path";
import { linkage } from "../domain/transcript.ts";
import type { SourceFile } from "../domain/types.ts";
import type { SourceFiles } from "./ports.ts";

/** The record ids the transcripts read so far hold, and the ids their compactions point back to. */
class Linkage {
  readonly uuids = new Set<string>();
  readonly parents = new Set<string>();

  absorb(data: Uint8Array): void {
    const found = linkage(data);
    for (const id of found.uuids) this.uuids.add(id);
    for (const id of found.parents) this.parents.add(id);
  }

  missing(): string[] {
    return [...this.parents].filter((id) => !this.uuids.has(id));
  }
}

/** The first unused sibling that holds one of the missing turns, with its content. */
function holder(siblings: readonly string[], used: ReadonlySet<string>, missing: readonly string[], disk: SourceFiles): { path: string; data: Uint8Array } | undefined {
  for (const sibling of siblings) {
    if (used.has(sibling)) continue;
    const data = disk.read(sibling);
    const text = Buffer.from(data).toString("utf8");
    if (!missing.some((id) => text.includes(id))) continue;
    const held = linkage(Buffer.from(text, "utf8")).uuids;
    if (missing.some((id) => held.has(id))) return { path: sibling, data: Buffer.from(text, "utf8") };
  }
  return undefined;
}

/**
 * Reads a transcript and, from the same folder, every transcript that holds a turn one of its
 * compaction boundaries points back to, so a conversation continued across files is whole.
 */
export function withPredecessors(path: string, disk: SourceFiles): SourceFile[] {
  const first = disk.read(path);
  const files: SourceFile[] = [{ name: basename(path), data: first }];
  const known = new Linkage();
  known.absorb(first);
  const siblings = disk.siblings(path);
  const used = new Set<string>();
  for (let missing = known.missing(); missing.length > 0; missing = known.missing()) {
    const found = holder(siblings, used, missing, disk);
    if (found === undefined) break;
    used.add(found.path);
    files.push({ name: basename(found.path), data: found.data });
    known.absorb(found.data);
  }
  return files;
}
