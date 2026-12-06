import { createReadStream, createWriteStream } from "node:fs";
import { rename } from "node:fs/promises";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip, gzipSync } from "node:zlib";

export interface ArchiveFiles {
  gunzipLines(path: string): AsyncIterable<string>;
  gzipLines(path: string, lines: AsyncIterable<string>): Promise<void>;
  gzipBytes(text: string): number;
  rename(from: string, to: string): Promise<void>;
}

async function* withNewlines(
  lines: AsyncIterable<string>,
): AsyncIterable<string> {
  for await (const line of lines) {
    yield `${line}\n`;
  }
}

export const nodeArchiveFiles: ArchiveFiles = {
  async *gunzipLines(path) {
    const source = createReadStream(path);
    const gunzip = createGunzip();
    source.on("error", (error) => gunzip.destroy(error));
    source.pipe(gunzip);
    try {
      yield* createInterface({ input: gunzip, crlfDelay: Infinity });
    } finally {
      source.destroy();
      gunzip.destroy();
    }
  },
  async gzipLines(path, lines) {
    await pipeline(
      Readable.from(withNewlines(lines)),
      createGzip(),
      createWriteStream(path),
    );
  },
  gzipBytes: (text) => gzipSync(text).length,
  rename: (from, to) => rename(from, to),
};
