import type { ArchivedFile } from "./types.ts";

export const FORMAT = "conversation-archive/1";

export interface ManifestFile {
  readonly path: string;
  readonly role: "conversation" | "artifact" | "attachment" | "raw";
  readonly origin: string;
  readonly versions?: number | undefined;
  readonly bytes: number;
  readonly sha256: string;
}

export interface Manifest {
  readonly format: typeof FORMAT;
  readonly packer: { readonly name: "archive-conversation"; readonly version: string };
  readonly title: string;
  readonly source: { readonly kind: string; readonly name: string };
  readonly startedAt?: string | undefined;
  readonly endedAt?: string | undefined;
  readonly packedAt: string;
  readonly messages: number;
  readonly files: ManifestFile[];
  readonly references: Reference[];
  readonly gaps: string[];
  readonly warnings: string[];
}

/** A published artifact or document link from the conversation, and where its content is in the archive. */
export interface Reference {
  readonly url: string;
  readonly archived: string | null;
}

/** Included files, and the published links some of them stand for (`--include URL=PATH`). */
export interface Included {
  readonly files: ArchivedFile[];
  readonly links: Map<string, string>;
}
