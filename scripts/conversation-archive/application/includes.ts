import { basename, relative, resolve, sep } from "node:path";
import { safePath } from "../domain/artifacts.ts";
import type { Included } from "../domain/manifest.ts";
import { parseInclude } from "../domain/pack-rules.ts";
import type { ArchivedFile } from "../domain/types.ts";
import type { SourceFiles } from "./ports.ts";

/** Copies an include into `files` unless a folder already holds it, and says where it is in the archive. */
function archive(include: { url: string | undefined; path: string }, folders: readonly string[], disk: SourceFiles, files: ArchivedFile[]): string {
  const { url, path } = include;
  const key = resolve(path);
  if (folders.includes(key)) {
    for (const file of disk.tree(path)) files.push({ path: safePath(file.name), content: file.data, origin: `included from ${basename(path)}/` });
    return "artifacts/";
  }
  const folder = folders.filter((f) => key.startsWith(f + sep)).sort((a, b) => a.length - b.length)[0];
  if (folder !== undefined) return `artifacts/${safePath(relative(folder, key))}`;
  files.push({ path: safePath(basename(path)), content: disk.read(path), origin: url === undefined ? "included" : `included for ${url}` });
  return `artifacts/${safePath(basename(path))}`;
}

/**
 * Reads `--include` values: a file keeps its base name, a folder keeps its inner layout. A value
 * `URL=PATH` also records that PATH holds the content published at URL. A path given twice is read
 * once, and a file inside an included folder is not copied again: its link points to the folder's copy.
 */
export function readIncludes(values: readonly string[], disk: SourceFiles): Included {
  const parsed = values.map(parseInclude);
  const folders = [...new Set(parsed.map((p) => resolve(p.path)).filter((p) => disk.isDirectory(p)))];
  const files: ArchivedFile[] = [];
  const links = new Map<string, string>();
  const read = new Map<string, string>();
  for (const include of parsed) {
    const key = resolve(include.path);
    const archived = read.get(key) ?? archive(include, folders, disk, files);
    read.set(key, archived);
    if (include.url !== undefined) links.set(include.url, archived);
  }
  return { files, links };
}
