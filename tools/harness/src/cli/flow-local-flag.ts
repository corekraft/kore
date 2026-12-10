import { environments, readOverlay } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";

const LOCAL = "local";

export async function localFlagOn(
  { deps }: CommandContext,
  flag: string,
): Promise<boolean> {
  const root = await deps.root().catch(() => undefined);
  if (
    root === undefined ||
    !(await environments(deps.fs, root)).includes(LOCAL)
  ) {
    return false;
  }
  const overlay = await readOverlay(deps.fs, root, LOCAL);
  return overlay.features[flag] === true;
}
