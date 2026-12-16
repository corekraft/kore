import { dryRunOf, publishOf, type Outcome } from "../cockpit/index.js";
import type { CliDeps, Command } from "../runtime/index.js";
import { publishHelp } from "./cockpit-help.js";

const POST_OFF =
  "The post step is off. Set COCKPIT_PUBLISH=1 to post the snapshot, or run harness cockpit publish --dry-run to print it without posting.\n";

const publish: Command = {
  summary:
    "print, or post, the cockpit snapshot of each service that has a plan",
  options: { "dry-run": "boolean" },
  help: publishHelp,
  async run({ options, deps }) {
    const observedAt = deps.clock.now().toISOString();
    if (options["dry-run"] === true) {
      return report(
        deps,
        await dryRunOf(deps.fs, await deps.root(), observedAt),
      );
    }
    if (deps.env.COCKPIT_PUBLISH !== "1") {
      deps.stderr(POST_OFF);
      return 1;
    }
    return report(
      deps,
      await publishOf(
        deps.fs,
        await deps.root(),
        observedAt,
        deps.env,
        globalThis.fetch,
      ),
    );
  },
};

function report(deps: CliDeps, outcome: Outcome): number {
  if (!outcome.ok) {
    for (const line of outcome.stderr) {
      deps.stderr(line);
    }
    return 1;
  }
  deps.stdout(outcome.stdout);
  return 0;
}

export const cockpitCommands: Record<string, Command> = { publish };
