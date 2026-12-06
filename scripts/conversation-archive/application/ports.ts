import type { SourceFile } from "../domain/types.ts";

/** How the archiver reads what it is given: the machine's files and the zip archives among them. */
export interface SourceFiles {
  exists(path: string): boolean;
  isDirectory(path: string): boolean;
  read(path: string): Uint8Array;
  /** The content of a file, or undefined when the path does not exist. */
  readIfPresent(path: string): Uint8Array | undefined;
  /** Every regular file under a directory, names relative to it. */
  tree(root: string): SourceFile[];
  unzip(data: Uint8Array): SourceFile[];
  /** The other `.jsonl` files of the folder that holds a file, as paths. */
  siblings(path: string): string[];
}

/** What packing needs from the machine. */
export interface PackEnv {
  readonly version: string;
  readonly sha256: (bytes: Uint8Array) => string;
}

/** Where the finished archive is written. */
export interface ArchiveOutput {
  write(path: string, entries: readonly { readonly path: string; readonly content: string | Uint8Array }[], mtime: Date): void;
}
