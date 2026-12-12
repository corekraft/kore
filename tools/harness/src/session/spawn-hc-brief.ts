import { join } from "node:path";
import type { FileSystem } from "../runtime/index.js";

export const INLINE_BRIEF_BYTES = 128 * 1024;

export function briefPointer(path: string): string {
  return `Your brief is longer than one command line can carry, so it is in ${path}. Read that file in full and do the work it describes.`;
}

export async function briefOperand(
  fs: Pick<FileSystem, "writeFile">,
  main: string,
  name: string,
  brief: string,
): Promise<string> {
  if (Buffer.byteLength(brief) <= INLINE_BRIEF_BYTES) {
    return brief;
  }
  const path = join(main, ".kore", "brief", `${name}.md`);
  await fs.writeFile(path, brief);
  return briefPointer(path);
}
