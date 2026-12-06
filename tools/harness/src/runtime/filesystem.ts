import { createReadStream } from "node:fs";
import {
  appendFile,
  glob,
  mkdir,
  readFile,
  open,
  readdir,
  rm,
  readlink,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname } from "node:path";

const GLOB_EXCLUDE = ["**/node_modules", "**/.git"];

const withoutCarriageReturn = (line: string): string =>
  line.endsWith("\r") ? line.slice(0, -1) : line;

export interface FileSystem {
  readFile(path: string): Promise<string>;
  readLines(path: string): AsyncIterable<string>;
  writeFile(path: string, content: string): Promise<void>;
  createFile(path: string, content: string): Promise<void>;
  appendFile(path: string, content: string): Promise<void>;
  exists(path: string): Promise<boolean>;
  readdir(path: string): Promise<string[]>;
  remove(path: string): Promise<void>;
  readlink(path: string): Promise<string>;
  mtimeMs(path: string): Promise<number>;
  isDirectory(path: string): Promise<boolean>;
  readHead(path: string, bytes: number): Promise<string>;
  readFrom(path: string, offset: number): Promise<string>;
  hasGlobMatch(cwd: string, pattern: string): Promise<boolean>;
}

export const nodeFileSystem: FileSystem = {
  readFile: (path) => readFile(path, "utf8"),
  async *readLines(path) {
    const input = createReadStream(path, { encoding: "utf8" });
    try {
      let rest = "";
      for await (const chunk of input) {
        const parts = `${rest}${chunk}`.split("\n");
        rest = parts.pop() ?? "";
        for (const part of parts) {
          yield withoutCarriageReturn(part);
        }
      }
      if (rest !== "") {
        yield withoutCarriageReturn(rest);
      }
    } finally {
      input.destroy();
    }
  },
  async writeFile(path, content) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  },
  async createFile(path, content) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, { flag: "wx" });
  },
  async appendFile(path, content) {
    await mkdir(dirname(path), { recursive: true });
    await appendFile(path, content);
  },
  async exists(path) {
    try {
      await stat(path);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw error;
    }
  },
  readdir: (path) => readdir(path),
  remove: (path) => rm(path, { force: true }),
  readlink: (path) => readlink(path),
  async mtimeMs(path) {
    return (await stat(path)).mtimeMs;
  },
  async isDirectory(path) {
    try {
      return (await stat(path)).isDirectory();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }
      throw error;
    }
  },
  async readHead(path, bytes) {
    const file = await open(path, "r");
    try {
      const buffer = Buffer.alloc(bytes);
      const { bytesRead } = await file.read(buffer, 0, bytes, 0);
      return buffer.toString("utf8", 0, bytesRead);
    } finally {
      await file.close();
    }
  },
  async readFrom(path, offset) {
    const file = await open(path, "r");
    try {
      const { size } = await file.stat();
      if (offset >= size) {
        return "";
      }
      const buffer = Buffer.alloc(size - offset);
      const { bytesRead } = await file.read(buffer, 0, buffer.length, offset);
      return buffer.toString("utf8", 0, bytesRead);
    } finally {
      await file.close();
    }
  },
  async hasGlobMatch(cwd, pattern) {
    for await (const path of glob(pattern, { cwd, exclude: GLOB_EXCLUDE })) {
      return path.length > 0;
    }
    return false;
  },
};
