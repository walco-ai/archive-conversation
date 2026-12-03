import { inflateRawSync } from "node:zlib";
import type { SourceFile } from "../../domain/types.ts";
import { SourceError } from "../../domain/types.ts";

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

interface CentralEntry {
  readonly name: string;
  readonly flags: number;
  readonly method: number;
  readonly compressed: number;
  readonly local: number;
  /** Where the next central entry starts. */
  readonly next: number;
}

function findEndOfDirectory(view: Buffer): number {
  for (let i = view.length - 22; i >= Math.max(0, view.length - 22 - 0xffff); i -= 1) {
    if (view.readUInt32LE(i) === EOCD) return i;
  }
  throw new SourceError("not a zip archive (no end of central directory)");
}

function readCentralEntry(view: Buffer, offset: number): CentralEntry {
  if (view.readUInt32LE(offset) !== CENTRAL) throw new SourceError("corrupt zip central directory");
  const nameLength = view.readUInt16LE(offset + 28);
  const extraLength = view.readUInt16LE(offset + 30);
  const commentLength = view.readUInt16LE(offset + 32);
  return {
    name: view.subarray(offset + 46, offset + 46 + nameLength).toString("utf8"),
    flags: view.readUInt16LE(offset + 8),
    method: view.readUInt16LE(offset + 10),
    compressed: view.readUInt32LE(offset + 20),
    local: view.readUInt32LE(offset + 42),
    next: offset + 46 + nameLength + extraLength + commentLength,
  };
}

function extract(view: Buffer, entry: CentralEntry): Uint8Array {
  const { name, local, method } = entry;
  if ((entry.flags & 1) !== 0) throw new SourceError(`${name}: encrypted zip entries are not supported`);
  if (view.readUInt32LE(local) !== LOCAL) throw new SourceError(`${name}: corrupt zip local header`);
  const start = local + 30 + view.readUInt16LE(local + 26) + view.readUInt16LE(local + 28);
  const body = view.subarray(start, start + entry.compressed);
  if (method === 0) return new Uint8Array(body);
  if (method === 8) return new Uint8Array(inflateRawSync(body));
  throw new SourceError(`${name}: unsupported zip compression method ${method}`);
}

/** Reads every file of a zip archive (stored or deflated entries, no ZIP64, no encryption). */
export function readZip(data: Uint8Array): SourceFile[] {
  const view = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const eocd = findEndOfDirectory(view);
  const count = view.readUInt16LE(eocd + 10);
  let offset = view.readUInt32LE(eocd + 16);
  if (count === 0xffff || offset === 0xffffffff) throw new SourceError("ZIP64 archives are not supported; unzip it and pass the folder");
  const files: SourceFile[] = [];
  for (let n = 0; n < count; n += 1) {
    const entry = readCentralEntry(view, offset);
    offset = entry.next;
    if (!entry.name.endsWith("/")) files.push({ name: entry.name, data: extract(view, entry) });
  }
  return files;
}
