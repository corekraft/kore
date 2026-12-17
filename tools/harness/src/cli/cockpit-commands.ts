import {
  dryRunOf,
  dryRunTilesUptimeOf,
  dryRunUptimeOf,
  postTilesUptimeOf,
  postUptimeOf,
  publishOf,
  type Outcome,
} from "../cockpit/index.js";
import type { CliDeps, Command } from "../runtime/index.js";
import { publishHelp, uptimeHelp } from "./cockpit-help.js";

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

const UPTIME_POST_OFF =
  "The post step is off. Set COCKPIT_PUBLISH=1 to post the uptime field, or run harness cockpit uptime --dry-run to print it without posting.\n";

const uptime: Command = {
  summary:
    "print, or post, the uptime field of the log folder named by COCKPIT_LOG_DIR, or of a tiles check with --tiles-url",
  options: {
    "dry-run": "boolean",
    "tiles-url": "string",
    environment: "string",
  },
  help: uptimeHelp,
  async run({ options, deps }) {
    const observedAt = deps.clock.now().toISOString();
    const tilesUrl = options["tiles-url"];
    if (typeof tilesUrl === "string") {
      return runTilesUptime(options, deps, tilesUrl, observedAt);
    }
    const logDir = deps.env.COCKPIT_LOG_DIR;
    if (!logDir) {
      deps.stderr(
        "COCKPIT_LOG_DIR is not set. Set it to the canary log folder, such as /var/lib/undercurrent/nonprod, then run the command again.\n",
      );
      return 1;
    }
    if (options["dry-run"] === true) {
      return report(deps, await dryRunUptimeOf(deps.fs, logDir, observedAt));
    }
    if (deps.env.COCKPIT_PUBLISH !== "1") {
      deps.stderr(UPTIME_POST_OFF);
      return 1;
    }
    return report(
      deps,
      await postUptimeOf(
        deps.fs,
        logDir,
        observedAt,
        deps.env,
        globalThis.fetch,
      ),
    );
  },
};

async function runTilesUptime(
  options: Readonly<Record<string, string | boolean>>,
  deps: CliDeps,
  tilesUrl: string,
  observedAt: string,
): Promise<number> {
  const environment = options.environment;
  if (typeof environment !== "string") {
    deps.stderr(
      "--environment is not set. Name the environment that the tiles check reads, such as --environment nonprod, then run the command again. Nothing is printed or posted.\n",
    );
    return 1;
  }
  if (options["dry-run"] === true) {
    return report(
      deps,
      await dryRunTilesUptimeOf(
        tilesUrl,
        environment,
        observedAt,
        globalThis.fetch,
      ),
    );
  }
  if (deps.env.COCKPIT_PUBLISH !== "1") {
    deps.stderr(UPTIME_POST_OFF);
    return 1;
  }
  return report(
    deps,
    await postTilesUptimeOf(
      tilesUrl,
      environment,
      observedAt,
      deps.env,
      globalThis.fetch,
    ),
  );
}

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

export const cockpitCommands: Record<string, Command> = { publish, uptime };
