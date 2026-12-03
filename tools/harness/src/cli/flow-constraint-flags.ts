import {
  FlagError,
  environments,
  readManifest,
  readOverlay,
} from "../flag/index.js";
import type { FlagFacts } from "../flow/index.js";
import type { CommandContext } from "../runtime/index.js";
import { root } from "./flag-command-helpers.js";

export async function flagStatesOf(
  context: CommandContext,
): Promise<FlagFacts[] | { error: string }> {
  const { fs } = context.deps;
  try {
    const base = await root(context);
    const on = new Set<string>();
    for (const environment of await environments(fs, base)) {
      const overlay = await readOverlay(fs, base, environment);
      for (const [flag, value] of Object.entries(overlay.features)) {
        if (value === true) {
          on.add(flag);
        }
      }
    }
    const manifest = await readManifest(fs, base);
    return manifest.map(({ name }) => ({ flag: name, on: on.has(name) }));
  } catch (error) {
    if (error instanceof FlagError) {
      return { error: error.message };
    }
    throw error;
  }
}
