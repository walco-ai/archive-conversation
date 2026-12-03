import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readIncludes } from "../../application/includes.ts";
import { pack } from "../../application/pack.ts";
import { loadSource } from "../../application/source.ts";
import { parseInclude } from "../../domain/pack-rules.ts";
import { packReport } from "./report.ts";
import { EXIT_OK, EXIT_USAGE } from "./runtime.ts";
import type { Runtime } from "./runtime.ts";
import { USAGE } from "./usage.ts";

function parsePackArgs(args: readonly string[]) {
  return parseArgs({
    args: [...args],
    allowPositionals: true,
    strict: true,
    options: {
      out: { type: "string" },
      conversation: { type: "string" },
      include: { type: "string", multiple: true, default: [] },
      title: { type: "string" },
      reconstructed: { type: "boolean", default: false },
      force: { type: "boolean", default: false },
    },
  });
}

/** `pack SOURCE`: normalizes one conversation into a .tar.gz archive. */
export function runPack(args: readonly string[], rt: Runtime): number {
  const { values, positionals } = parsePackArgs(args);
  const source = positionals[0];
  if (source === undefined || positionals.length > 1) {
    rt.io.stderr(`pack takes exactly one SOURCE\n\n${USAGE}`);
    return EXIT_USAGE;
  }
  const missing = [source, ...values.include.map((v) => parseInclude(v).path)].find((path) => !rt.files.exists(path));
  if (missing !== undefined) {
    rt.io.stderr(`not found: ${missing}\n`);
    return EXIT_USAGE;
  }
  const choice = { selector: values.conversation, title: values.title, reconstructed: values.reconstructed };
  const loaded = loadSource(resolve(source), choice, rt.files);
  const conversation = values.title === undefined ? loaded : { ...loaded, title: values.title };
  const packed = pack({ conversation, sourceName: basename(source), included: readIncludes(values.include, rt.files), packedAt: rt.now }, rt.env);
  const out = resolve(values.out ?? `${packed.root}.tar.gz`);
  if (rt.files.exists(out) && !values.force) {
    rt.io.stderr(`${out} already exists; pass --force to overwrite\n`);
    return EXIT_USAGE;
  }
  rt.output.write(out, packed.entries, new Date(conversation.endedAt ?? rt.now.toISOString()));
  rt.io.stdout(packReport(packed, out));
  return EXIT_OK;
}
