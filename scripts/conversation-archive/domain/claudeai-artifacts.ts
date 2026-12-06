import type { ArtifactStore } from "./artifacts.ts";
import type { Block } from "./types.ts";
import { isRecord, str } from "./types.ts";

const EXTENSIONS: Record<string, string> = {
  "text/markdown": ".md",
  "text/html": ".html",
  "image/svg+xml": ".svg",
  "application/vnd.ant.react": ".jsx",
  "application/vnd.ant.mermaid": ".mmd",
  "text/plain": ".txt",
};

const LANGUAGES: Record<string, string> = {
  typescript: ".ts", javascript: ".js", python: ".py", tsx: ".tsx", jsx: ".jsx", html: ".html", css: ".css",
  json: ".json", sql: ".sql", bash: ".sh", shell: ".sh", yaml: ".yaml", markdown: ".md", go: ".go", rust: ".rs",
  java: ".java", kotlin: ".kt", swift: ".swift", ruby: ".rb", php: ".php", csharp: ".cs", c: ".c", cpp: ".cpp",
};

function artifactName(input: Record<string, unknown>, id: string): string {
  const type = str(input["type"]) ?? "";
  const language = (str(input["language"]) ?? "").toLowerCase();
  const ext = EXTENSIONS[type] ?? LANGUAGES[language] ?? ".txt";
  return id.endsWith(ext) ? id : `${id}${ext}`;
}

function replacement(input: Record<string, unknown>): { oldText: string; newText: string; all: false } | undefined {
  const oldText = str(input["old_str"]);
  const newText = str(input["new_str"]);
  return oldText !== undefined && newText !== undefined ? { oldText, newText, all: false } : undefined;
}

function replayArtifact(input: Record<string, unknown>, store: ArtifactStore, keys: Map<string, string>): void {
  const id = str(input["id"]);
  if (id === undefined) return;
  let key = keys.get(id);
  if (key === undefined) {
    key = artifactName(input, id);
    keys.set(id, key);
  }
  const command = str(input["command"]);
  const content = str(input["content"]);
  if ((command === "create" || command === "rewrite") && content !== undefined) store.write(key, content, "artifact");
  const edit = command === "update" ? replacement(input) : undefined;
  if (edit !== undefined) store.replace(key, edit, "artifact");
}

function replayFile(name: string, input: Record<string, unknown>, store: ArtifactStore): void {
  const path = str(input["path"]);
  if (path === undefined) return;
  if (name === "create_file") {
    const text = str(input["file_text"]);
    if (text !== undefined) store.write(path, text, `tool ${name}`);
  } else if (name === "str_replace") {
    const edit = replacement(input);
    if (edit !== undefined) store.replace(path, edit, `tool ${name}`);
  }
}

/** Replays one tool call of a claude.ai conversation into the store. */
export function replay(block: Extract<Block, { kind: "tool_call" }>, store: ArtifactStore, keys: Map<string, string>): void {
  if (!isRecord(block.input)) return;
  if (block.name === "artifacts") replayArtifact(block.input, store, keys);
  else replayFile(block.name, block.input, store);
}
