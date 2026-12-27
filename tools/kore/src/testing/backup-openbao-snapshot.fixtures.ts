import { gzipSync } from "node:zlib";

const archiveFiles = [
  "meta.json",
  "state.bin",
  "SHA256SUMS",
  "SHA256SUMS.sealed",
];

export interface SnapshotEntry {
  name: string;
  body: Buffer;
}

const BLOCK = 512;

function headerOf(name: string, size: number): Buffer {
  const block = Buffer.alloc(BLOCK);
  block.write(name, 0, 100, "utf8");
  block.write("0000644\0", 100, 8, "ascii");
  block.write("0000000\0", 108, 8, "ascii");
  block.write("0000000\0", 116, 8, "ascii");
  block.write(`${size.toString(8).padStart(11, "0")}\0`, 124, 12, "ascii");
  block.write("00000000000\0", 136, 12, "ascii");
  block.fill(" ", 148, 156);
  block.write("0", 156, 1, "ascii");
  block.write("ustar\0", 257, 6, "ascii");
  block.write("00", 263, 2, "ascii");
  let sum = 0;
  for (const byte of block) {
    sum += byte;
  }
  block.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, 8, "ascii");
  return block;
}

export function tarOf(entries: readonly SnapshotEntry[]): Buffer {
  const parts: Buffer[] = [];
  for (const { name, body } of entries) {
    parts.push(
      headerOf(name, body.byteLength),
      body,
      Buffer.alloc((BLOCK - (body.byteLength % BLOCK)) % BLOCK),
    );
  }
  parts.push(Buffer.alloc(2 * BLOCK));
  return Buffer.concat(parts);
}

export function completeEntries(): SnapshotEntry[] {
  return archiveFiles.map((name) => ({
    name,
    body: Buffer.from(`made-up ${name}`),
  }));
}

export function snapshotOf(
  entries: readonly SnapshotEntry[] = completeEntries(),
): Buffer {
  return gzipSync(tarOf(entries));
}
