import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import type { PackEnv, SourceFiles } from "../../application/ports.ts";
import type { SourceFile } from "../../domain/types.ts";
import { readZip } from "./zip.ts";

const SKIPPED_DIRS = new Set([".git", "node_modules"]);

/** Reads every regular file under a directory, names relative to it. */
function readTree(root: string): SourceFile[] {
  const files: SourceFile[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) walk(path);
      } else if (entry.isFile()) {
        files.push({ name: relative(root, path).split("\\").join("/"), data: readFileSync(path) });
      }
    }
  };
  walk(root);
  return files;
}

/** The files of the machine the archiver runs on. */
export const machineFiles: SourceFiles = {
  exists: existsSync,
  isDirectory: (path) => statSync(path).isDirectory(),
  read: (path) => readFileSync(path),
  readIfPresent: (path) => (existsSync(path) ? readFileSync(path) : undefined),
  tree: readTree,
  unzip: readZip,
  siblings: (path) => {
    const dir = dirname(resolve(path));
    return readdirSync(dir)
      .filter((n) => n.endsWith(".jsonl") && n !== basename(path))
      .map((n) => join(dir, n));
  },
};

/** The plugin's version, read from its manifest next to the scripts; "unknown" when unreadable. */
export function pluginVersion(): string {
  try {
    const manifest: unknown = JSON.parse(readFileSync(new URL("../../../../.claude-plugin/plugin.json", import.meta.url), "utf8"));
    const version = typeof manifest === "object" && manifest !== null ? (manifest as Record<string, unknown>)["version"] : undefined;
    return typeof version === "string" ? version : "unknown";
  } catch {
    return "unknown";
  }
}

export const machinePackEnv = (): PackEnv => ({
  version: pluginVersion(),
  sha256: (bytes) => createHash("sha256").update(bytes).digest("hex"),
});
