import type { Packed } from "../../application/pack.ts";

function artifactLines(manifest: Packed["manifest"]): string[] {
  return manifest.files
    .filter((f) => f.role === "artifact")
    .map((f) => `  ${f.path} (${f.origin}${f.versions !== undefined && f.versions > 1 ? `, ${f.versions} versions` : ""})`);
}

function referenceLines(manifest: Packed["manifest"]): string[] {
  if (manifest.references.length === 0) return [];
  const missing = manifest.references.filter((r) => r.archived === null);
  const lines = [`references: ${manifest.references.length - missing.length} of ${manifest.references.length} published artifacts and documents are in the archive`];
  if (missing.length > 0) lines.push("not in the archive (fetch each one and re-run with --include URL=PATH):", ...missing.map((r) => `  ${r.url}`));
  return lines;
}

function listed(title: string, items: readonly string[]): string[] {
  return items.length > 0 ? [title, ...items.map((item) => `  ${item}`)] : [];
}

/** What `pack` prints once the archive is written. */
export function packReport(packed: Packed, out: string): string {
  const { manifest } = packed;
  const count = (role: string): number => manifest.files.filter((f) => f.role === role).length;
  const lines = [
    `archive-conversation ${manifest.packer.version}`,
    `archive: ${out}`,
    `root folder: ${packed.root}/`,
    `title: ${manifest.title}`,
    `source: ${manifest.source.kind} (${manifest.source.name})`,
    `messages: ${manifest.messages}, artifacts: ${count("artifact")}, attachments: ${count("attachment")}, raw files: ${count("raw")}`,
    ...artifactLines(manifest),
    ...referenceLines(manifest),
    ...listed("incomplete:", manifest.gaps),
    ...listed("warnings:", manifest.warnings),
  ];
  return `${lines.join("\n")}\n`;
}
