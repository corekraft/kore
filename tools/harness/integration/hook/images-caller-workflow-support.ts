import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { nodeFileSystem } from "../../src/runtime/index.js";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const CALLER = join(repo, ".github/workflows/images.yml");

export const callerText = (): Promise<string> =>
  nodeFileSystem.readFile(CALLER);

export function callerJobText(body: string, id: string): string {
  const lines = body.split("\n");
  const start = lines.indexOf(`  ${id}:`);
  if (start < 0) {
    throw new Error(`the caller workflow has no job named "${id}"`);
  }
  const next = lines.findIndex(
    (line, index) => index > start && /^ {2}[a-z][\w-]*:$/.test(line),
  );
  return lines.slice(start, next < 0 ? lines.length : next).join("\n");
}

export function callerJobIds(body: string): string[] {
  const lines = body.split("\n");
  const start = lines.indexOf("jobs:");
  return lines.slice(start + 1).flatMap((line) => {
    const id = /^ {2}([a-z][\w-]*):$/.exec(line)?.[1];
    return id === undefined ? [] : [id];
  });
}
