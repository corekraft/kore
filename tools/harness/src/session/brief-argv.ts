import { join } from "node:path";
import type { FileSystem } from "../runtime/index.js";
import { INLINE_BRIEF_BYTES } from "./spawn-hc-brief.js";

/**
 * The `session spawn` flags that carry a brief. A brief that fits one argv element goes inline as --brief; a longer one
 * (the diff a review run hands its reviewer, say) is written under the checkout's .kore/brief and named by --brief-file,
 * so the spawn's own argv never exceeds the kernel's per-argument limit (#3037).
 */
export async function briefFlags(
  fs: Pick<FileSystem, "writeFile">,
  root: string,
  name: string,
  brief: string,
): Promise<string[]> {
  if (Buffer.byteLength(brief) <= INLINE_BRIEF_BYTES) {
    return ["--brief", brief];
  }
  const path = join(root, ".kore", "brief", `${name}.task.md`);
  await fs.writeFile(path, brief);
  return ["--brief-file", path];
}
