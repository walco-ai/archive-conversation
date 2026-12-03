import type { Reference } from "./manifest.ts";
import type { ArchivedFile } from "./types.ts";

/** Lowercase ASCII slug, at most 60 characters. */
export function slugify(text: string): string {
  const slug = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return slug === "" ? "conversation" : slug;
}

/** Splits `URL=PATH` into its parts; a plain path has no URL. */
export function parseInclude(value: string): { url: string | undefined; path: string } {
  const match = /^(https?:\/\/[^=\s]+)=(.+)$/.exec(value);
  return match?.[1] !== undefined && match[2] !== undefined ? { url: match[1], path: match[2] } : { url: undefined, path: value };
}

function archivedByTail(source: string, artifacts: readonly ArchivedFile[]): string | null {
  const parts = source.split("/").filter(Boolean);
  for (let n = parts.length; n >= 1; n -= 1) {
    const tail = parts.slice(-n).join("/");
    const match = artifacts.find((a) => a.path === tail || a.path.endsWith(`/${tail}`));
    if (match !== undefined) return `artifacts/${match.path}`;
  }
  return null;
}

/** What `resolveReferences` reads: the links the conversation mentions and where their content may be. */
export interface ReferenceSources {
  readonly urls: readonly string[];
  readonly published: Record<string, string>;
  readonly links: ReadonlyMap<string, string>;
  readonly artifacts: readonly ArchivedFile[];
}

/**
 * Says where each referenced link's content is in the archive: an explicit `--include URL=PATH`
 * first, then the file the session published at that link, matched by its trailing path.
 */
export function resolveReferences(sources: ReferenceSources): Reference[] {
  return sources.urls.map((url) => {
    const explicit = sources.links.get(url);
    if (explicit !== undefined) return { url, archived: explicit };
    const source = sources.published[url];
    return { url, archived: source === undefined ? null : archivedByTail(source, sources.artifacts) };
  });
}

function sameContent(a: string | Uint8Array, b: string | Uint8Array): boolean {
  return Buffer.from(a).equals(Buffer.from(b));
}

/**
 * Merges included files over the recovered artifacts. On a path clash an included file wins over a
 * recovered one, and the later of two included files wins; a warning is raised only when the
 * contents differ.
 */
export function mergeArtifacts(recovered: readonly ArchivedFile[], included: readonly ArchivedFile[], warnings: string[]): ArchivedFile[] {
  const byPath = new Map(recovered.map((f) => [f.path, { file: f, recovered: true }]));
  for (const file of included) {
    const previous = byPath.get(file.path);
    if (previous !== undefined && sameContent(previous.file.content, file.content)) {
      if (previous.recovered) byPath.set(file.path, { file, recovered: false });
      continue;
    }
    if (previous !== undefined) {
      warnings.push(previous.recovered
        ? `artifacts/${file.path}: included file replaces a different version rebuilt from the conversation`
        : `artifacts/${file.path}: two different included files share this path; the last one is kept`);
    }
    byPath.set(file.path, { file, recovered: false });
  }
  return [...byPath.values()].map((e) => e.file).sort((a, b) => a.path.localeCompare(b.path));
}
