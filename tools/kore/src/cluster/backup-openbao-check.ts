import { gunzipSync } from "node:zlib";

export const requiredSnapshotFiles = [
  "meta.json",
  "state.bin",
  "SHA256SUMS",
  "SHA256SUMS.sealed",
] as const;

const BLOCK = 512;
const CHECKSUM_START = 148;
const CHECKSUM_END = 156;
const SIZE_START = 124;
const SIZE_END = 136;
const NAME_END = 100;
const AGE_BEGIN = "-----BEGIN AGE ENCRYPTED FILE-----";
const AGE_END = "-----END AGE ENCRYPTED FILE-----";

const GZIP_MESSAGE =
  "OpenBao returned a snapshot that is not a complete gzip stream, so nothing was encrypted or stored; read the snapshot again, and check that no proxy cut it";
const TAR_MESSAGE =
  "OpenBao returned a snapshot whose tar archive is cut or damaged, so nothing was encrypted or stored; read the snapshot again, and check that no proxy cut it";
const ARMOR_MESSAGE =
  "age did not return an armored age file, so nothing was stored; check the age binary of the kore-backup image";

function octalOf(field: Buffer): number {
  return Number.parseInt(
    field.toString("ascii").replace(/\0.*$/s, "").trim(),
    8,
  );
}

function checksumOf(header: Buffer): number {
  let sum = 0;
  for (let index = 0; index < BLOCK; index += 1) {
    const inChecksum = index >= CHECKSUM_START && index < CHECKSUM_END;
    sum += inChecksum ? 0x20 : header[index]!;
  }
  return sum;
}

function isZeroBlock(block: Buffer): boolean {
  return block.every((byte) => byte === 0);
}

function entriesOf(tar: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;
  for (;;) {
    if (offset + BLOCK > tar.byteLength) {
      throw new Error(TAR_MESSAGE);
    }
    const header = tar.subarray(offset, offset + BLOCK);
    if (isZeroBlock(header)) {
      const next = tar.subarray(offset + BLOCK, offset + 2 * BLOCK);
      if (next.byteLength !== BLOCK || !isZeroBlock(next)) {
        throw new Error(TAR_MESSAGE);
      }
      return entries;
    }
    const size = octalOf(header.subarray(SIZE_START, SIZE_END));
    const stored = octalOf(header.subarray(CHECKSUM_START, CHECKSUM_END));
    if (Number.isNaN(size) || stored !== checksumOf(header)) {
      throw new Error(TAR_MESSAGE);
    }
    const bodyStart = offset + BLOCK;
    const bodyEnd = bodyStart + size;
    if (bodyEnd > tar.byteLength) {
      throw new Error(TAR_MESSAGE);
    }
    const name = header
      .subarray(0, NAME_END)
      .toString("utf8")
      .replace(/\0.*$/s, "");
    entries.set(name, tar.subarray(bodyStart, bodyEnd));
    offset = bodyStart + Math.ceil(size / BLOCK) * BLOCK;
  }
}

export function assertCompleteSnapshot(snapshot: Buffer): void {
  let tar: Buffer;
  try {
    tar = gunzipSync(snapshot);
  } catch {
    throw new Error(GZIP_MESSAGE);
  }
  const entries = entriesOf(tar);
  for (const name of requiredSnapshotFiles) {
    const body = entries.get(name);
    if (body === undefined) {
      throw new Error(
        `OpenBao returned a snapshot with no ${name}, so nothing was encrypted or stored; read the snapshot again, and check that it is a Raft snapshot of OpenBao`,
      );
    }
    if (body.byteLength === 0) {
      throw new Error(
        `OpenBao returned a snapshot whose ${name} is empty, so nothing was encrypted or stored; read the snapshot again`,
      );
    }
  }
}

export function assertArmoredAge(text: string): void {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  if (lines[0] !== AGE_BEGIN || lines[lines.length - 1] !== AGE_END) {
    throw new Error(ARMOR_MESSAGE);
  }
}
