import type { ArchiveFiles } from "../runtime/index.js";

function enoent(path: string): Error {
  return Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
}

export class MemoryArchiveFiles implements ArchiveFiles {
  readonly opened: string[] = [];

  constructor(private readonly files: Map<string, string>) {}

  async *gunzipLines(path: string): AsyncIterable<string> {
    const text = this.files.get(path);
    if (text === undefined) {
      throw enoent(path);
    }
    this.opened.push(path);
    yield* text.split("\n").filter((line) => line !== "");
  }

  async gzipLines(path: string, lines: AsyncIterable<string>): Promise<void> {
    const out: string[] = [];
    for await (const line of lines) {
      out.push(line);
    }
    this.files.set(path, out.map((line) => `${line}\n`).join(""));
  }

  gzipBytes(text: string): number {
    return Buffer.byteLength(text);
  }

  rename(from: string, to: string): Promise<void> {
    const text = this.files.get(from);
    if (text === undefined) {
      return Promise.reject(enoent(from));
    }
    this.files.delete(from);
    this.files.set(to, text);
    return Promise.resolve();
  }
}
