import { join } from "node:path";
import { HARNESS_CONFIG, parseHarnessConfig } from "../flow/index.js";
import type { FileSystem } from "../runtime/index.js";

export async function compactionCapOf(
  fs: FileSystem,
  root: string,
): Promise<number | undefined> {
  let text: string;
  try {
    text = await fs.readFile(join(root, HARNESS_CONFIG));
  } catch {
    return undefined;
  }
  const parsed = parseHarnessConfig(text, HARNESS_CONFIG);
  return "error" in parsed ? undefined : parsed.compactionCap;
}
