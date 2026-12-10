import { runShadow, type ShadowPaths } from "./shadow.js";
import { publicPathGetter } from "./public-path-getter.js";
import type { Runner } from "../runtime/index.js";

export const SHADOW_PATHS: ShadowPaths = {
  applied: "/etc/kore-host-update/applied",
  record: "/var/lib/kore-host-update/record.jsonl",
  clone: "/var/lib/kore-host-update/kore.git",
};

const USAGE = "Usage: host-update [--help]\n";

export interface ShadowCommandDeps {
  runner: Runner;
  fetcher: typeof fetch;
  now: () => Date;
  installed: string | null;
  write: (text: string) => void;
  writeError: (text: string) => void;
}

export async function shadowCommand(
  args: readonly string[],
  deps: ShadowCommandDeps,
): Promise<number> {
  if (args.length === 0) {
    const line = await runShadow({
      runner: deps.runner,
      get: publicPathGetter(deps.fetcher),
      now: deps.now,
      installed: deps.installed,
      paths: SHADOW_PATHS,
    });
    deps.write(`${line}\n`);
    return 0;
  }
  if (args.length === 1 && args[0] === "--help") {
    deps.write(USAGE);
    return 0;
  }
  deps.writeError(`Unknown arguments: ${args.join(" ")}.\n${USAGE}`);
  return 2;
}
