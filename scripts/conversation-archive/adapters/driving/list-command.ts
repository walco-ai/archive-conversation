import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadExport } from "../../application/source.ts";
import { summarize } from "../../domain/claudeai.ts";
import { EXIT_OK, EXIT_USAGE } from "./runtime.ts";
import type { Runtime } from "./runtime.ts";
import { USAGE } from "./usage.ts";

/** `list SOURCE`: prints the conversations of a claude.ai export, most recent first. */
export function runList(args: readonly string[], rt: Runtime): number {
  const { positionals } = parseArgs({ args: [...args], allowPositionals: true, strict: true, options: {} });
  const source = positionals[0];
  if (source === undefined || positionals.length > 1) {
    rt.io.stderr(`list takes exactly one SOURCE\n\n${USAGE}`);
    return EXIT_USAGE;
  }
  for (const s of summarize(loadExport(resolve(source), rt.files))) {
    rt.io.stdout(`${s.uuid}  ${s.updatedAt.slice(0, 10)}  ${String(s.messages).padStart(4)} msgs  ${s.name}\n`);
  }
  return EXIT_OK;
}
