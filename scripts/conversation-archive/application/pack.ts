import { mergeArtifacts, resolveReferences, slugify } from "../domain/pack-rules.ts";
import { FORMAT } from "../domain/manifest.ts";
import type { Included, Manifest, ManifestFile, Reference } from "../domain/manifest.ts";
import { renderMarkdown } from "../domain/render.ts";
import { findSecrets } from "../domain/secrets.ts";
import { safePath } from "../domain/artifacts.ts";
import type { ArchivedFile, Conversation } from "../domain/types.ts";
import type { PackEnv } from "./ports.ts";

export type { Manifest };

/** A tar entry: a path in the archive and its content. */
export interface PackedEntry {
  readonly path: string;
  readonly content: string | Uint8Array;
}

export interface Packed {
  readonly root: string;
  readonly entries: PackedEntry[];
  readonly manifest: Manifest;
}

/** What to pack: the conversation, the name of its source, the included files, and when. */
export interface PackRequest {
  readonly conversation: Conversation;
  readonly sourceName: string;
  readonly included: Included;
  readonly packedAt: Date;
}

interface Laid {
  readonly path: string;
  readonly role: ManifestFile["role"];
  readonly file: ArchivedFile;
}

function bytesOf(content: string | Uint8Array): Uint8Array {
  return typeof content === "string" ? Buffer.from(content, "utf8") : content;
}

function describe(laid: Laid, env: PackEnv): ManifestFile {
  const bytes = bytesOf(laid.file.content);
  return {
    path: laid.path,
    role: laid.role,
    origin: laid.file.origin,
    ...(laid.file.versions !== undefined ? { versions: laid.file.versions } : {}),
    bytes: bytes.length,
    sha256: env.sha256(bytes),
  };
}

function markdownOf(conversation: Conversation, artifacts: ArchivedFile[], references: Reference[]): string {
  const given = (conversation.kind === "markdown" || conversation.kind === "reconstructed") ? conversation.raw[0] : undefined;
  return given !== undefined ? String(given.content) : renderMarkdown({ ...conversation, artifacts }, references);
}

function jsonOf(conversation: Conversation, artifacts: ArchivedFile[], references: Reference[]): string {
  return JSON.stringify(
    {
      title: conversation.title,
      kind: conversation.kind,
      startedAt: conversation.startedAt,
      endedAt: conversation.endedAt,
      messages: conversation.messages,
      artifacts: artifacts.map((a) => ({ path: `artifacts/${a.path}`, origin: a.origin, versions: a.versions })),
      references,
      gaps: conversation.gaps,
    },
    null,
    2,
  );
}

function layOut(conversation: Conversation, artifacts: ArchivedFile[], references: Reference[]): Laid[] {
  return [
    { path: "conversation.md", role: "conversation", file: { path: "", content: markdownOf(conversation, artifacts, references), origin: "rendered" } },
    { path: "conversation.json", role: "conversation", file: { path: "", content: jsonOf(conversation, artifacts, references), origin: "normalized" } },
    ...artifacts.map((f) => ({ path: `artifacts/${f.path}`, role: "artifact" as const, file: f })),
    ...conversation.attachments.map((f) => ({ path: `attachments/${f.path}`, role: "attachment" as const, file: f })),
    ...conversation.raw.map((f) => ({ path: `raw/${safePath(f.path)}`, role: "raw" as const, file: f })),
  ];
}

function secretWarnings(laid: readonly Laid[]): string[] {
  const decoder = new TextDecoder();
  const warnings: string[] = [];
  for (const { path, role, file } of laid) {
    if (role === "conversation" && path.endsWith(".json")) continue;
    const kinds = findSecrets(decoder.decode(bytesOf(file.content)));
    if (kinds.length > 0) warnings.push(`${path}: possible secret (${kinds.join(", ")}); review before sharing or committing`);
  }
  return warnings;
}

/** Lays out the archive: conversation.md and .json, artifacts/, attachments/, raw/, manifest.json. */
export function pack(request: PackRequest, env: PackEnv): Packed {
  const { conversation, packedAt } = request;
  const warnings = [...conversation.warnings];
  const artifacts = mergeArtifacts(conversation.artifacts, request.included.files, warnings);
  const references = resolveReferences({ urls: conversation.references, published: conversation.published, links: request.included.links, artifacts });
  const root = `${(conversation.startedAt ?? packedAt.toISOString()).slice(0, 10)}-${slugify(conversation.title)}`;
  const laid = layOut(conversation, artifacts, references);
  warnings.push(...secretWarnings(laid));
  const manifest: Manifest = {
    format: FORMAT,
    packer: { name: "archive-conversation", version: env.version },
    title: conversation.title,
    source: { kind: conversation.kind, name: request.sourceName },
    startedAt: conversation.startedAt,
    endedAt: conversation.endedAt,
    packedAt: packedAt.toISOString(),
    messages: conversation.messages.length,
    files: laid.map((l) => describe(l, env)),
    references,
    gaps: conversation.gaps,
    warnings,
  };
  const entries: PackedEntry[] = [
    { path: `${root}/manifest.json`, content: `${JSON.stringify(manifest, null, 2)}\n` },
    ...laid.map(({ path, file }) => ({ path: `${root}/${path}`, content: file.content })),
  ];
  return { root, entries, manifest };
}
