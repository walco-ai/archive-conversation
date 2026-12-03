import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ArchiveOutput } from "../../application/ports.ts";
import { tarGzip } from "./tar.ts";

/** Writes the archive as a .tar.gz file, creating its folder. */
export const archiveFile: ArchiveOutput = {
  write: (path, entries, mtime) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, tarGzip(entries, mtime));
  },
};
