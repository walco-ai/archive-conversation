import { runList } from "./list-command.ts";
import { runPack } from "./pack-command.ts";
import { EXIT_OK, EXIT_SOURCE, EXIT_USAGE } from "./runtime.ts";
import type { Io, Runtime } from "./runtime.ts";
import { SourceError } from "../../domain/types.ts";
import { USAGE } from "./usage.ts";

type Command = (args: readonly string[], rt: Runtime) => number;

const printVersion: Command = (_args, rt) => {
  rt.io.stdout(`archive-conversation ${rt.env.version}\n`);
  return EXIT_OK;
};

const printHelp: Command = (_args, rt) => {
  rt.io.stdout(USAGE);
  return EXIT_OK;
};

const COMMANDS = new Map<string, Command>([
  ["pack", runPack],
  ["list", runList],
  ["version", printVersion],
  ["--version", printVersion],
  ["-h", printHelp],
  ["--help", printHelp],
  ["help", printHelp],
]);

function isParseArgsError(error: unknown): error is TypeError {
  return error instanceof TypeError && "code" in error && typeof error.code === "string" && error.code.startsWith("ERR_PARSE_ARGS");
}

/** The exit code of a failed command; an unexpected error is thrown again. */
function exitFor(error: unknown, io: Io): number {
  if (error instanceof SourceError || error instanceof SyntaxError) {
    io.stderr(`source error: ${error.message}\n`);
    return EXIT_SOURCE;
  }
  if (isParseArgsError(error)) {
    io.stderr(`${error.message}\n\n${USAGE}`);
    return EXIT_USAGE;
  }
  throw error;
}

/** Runs the command `argv` names. Returns the process exit code. */
export function run(argv: readonly string[], rt: Runtime): number {
  const [name, ...rest] = argv;
  if (name === undefined) {
    rt.io.stdout(USAGE);
    return EXIT_USAGE;
  }
  const command = COMMANDS.get(name);
  if (command === undefined) {
    rt.io.stderr(`unknown command "${name}"\n\n${USAGE}`);
    return EXIT_USAGE;
  }
  try {
    return command(rest, rt);
  } catch (error: unknown) {
    return exitFor(error, rt.io);
  }
}
