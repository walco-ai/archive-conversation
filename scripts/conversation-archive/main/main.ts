import { archiveFile } from "../adapters/driven/archive-file.ts";
import { machineFiles, machinePackEnv } from "../adapters/driven/disk.ts";
import { run } from "../adapters/driving/cli.ts";
import type { Io } from "../adapters/driving/runtime.ts";

const processIo: Io = {
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
};

/** Entry point: runs the command on the machine. Returns the process exit code. */
export function main(argv: readonly string[], io: Io = processIo, now: Date = new Date()): number {
  return run(argv, { io, now, files: machineFiles, env: machinePackEnv(), output: archiveFile });
}
