import type { ArchiveOutput, PackEnv, SourceFiles } from "../../application/ports.ts";

export const EXIT_OK = 0;
export const EXIT_SOURCE = 1;
export const EXIT_USAGE = 2;

export interface Io {
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
}

/** What a command runs on: where it prints, what time it is, and the machine it reads and writes. */
export interface Runtime {
  readonly io: Io;
  readonly now: Date;
  readonly files: SourceFiles;
  readonly env: PackEnv;
  readonly output: ArchiveOutput;
}
