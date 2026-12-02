import { join } from "node:path";
import type { FileSystem } from "../runtime/index.js";

export const CALLER_INLINE_BRIEF_BYTES = 100 * 1024;

export async function briefArgs(
  fs: Pick<FileSystem, "writeFile">,
  root: string,
  name: string,
  brief: string,
): Promise<string[]> {
  if (Buffer.byteLength(brief) <= CALLER_INLINE_BRIEF_BYTES) {
    return ["--brief", brief];
  }
  const path = join(root, ".kore", "brief", `${name}.task.md`);
  await fs.writeFile(path, brief);
  return ["--brief-file", path];
}
