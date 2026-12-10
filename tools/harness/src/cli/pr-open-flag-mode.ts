import {
  readInventory,
  type Inventory,
  type Mode,
} from "../guardrail/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";

export const FLAG_NAMES_RULE = "pr-open-flag-names";

export function flagNamesModeOf(inventory: Inventory): Mode {
  const row = inventory.guardrails.find((g) => g.rule === FLAG_NAMES_RULE);
  return row === undefined ? "audit" : row.mode;
}

export async function flagNamesModeOfContext({
  deps,
}: CommandContext): Promise<Mode> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    return "audit";
  }
  return flagNamesModeOf(
    await readInventory((path) => deps.fs.readFile(path), main),
  );
}
