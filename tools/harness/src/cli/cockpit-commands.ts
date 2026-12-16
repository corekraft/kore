import { dryRunOf } from "../cockpit/index.js";
import type { Command } from "../runtime/index.js";
import { publishHelp } from "./cockpit-help.js";

const NO_DRY_RUN =
  "The publish command posts to Undercurrent in a later slice, and only --dry-run is built. Run harness cockpit publish --dry-run to print the snapshot.\n";

const publish: Command = {
  summary: "print the cockpit snapshot of each service that has a plan",
  options: { "dry-run": "boolean" },
  help: publishHelp,
  async run({ options, deps }) {
    if (options["dry-run"] !== true) {
      deps.stderr(NO_DRY_RUN);
      return 1;
    }
    const result = await dryRunOf(
      deps.fs,
      await deps.root(),
      deps.clock.now().toISOString(),
    );
    if (!result.ok) {
      for (const line of result.stderr) {
        deps.stderr(line);
      }
      return 1;
    }
    deps.stdout(result.stdout);
    return 0;
  },
};

export const cockpitCommands: Record<string, Command> = { publish };
