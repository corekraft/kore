import {
  dryRunOf,
  dryRunUptimeOf,
  mandatesRunOf,
  postUptimeOf,
  publishInputOf,
  tilesCheckOf,
  type Outcome,
  type UptimeCheck,
} from "../cockpit/index.js";
import type { CliDeps, Command } from "../runtime/index.js";
import { publishHelp, uptimeHelp } from "./cockpit-help.js";

const POST_OFF =
  "The post step is off. Set COCKPIT_PUBLISH=1 to post the snapshot, or run harness cockpit publish --dry-run to print it without posting.\n";

const publish: Command = {
  summary:
    "print, or post, the cockpit snapshot of each service that has a plan, with the outside tiles check of an environment when --tiles-url is given",
  options: {
    "dry-run": "boolean",
    "tiles-url": "string",
    environment: "string",
  },
  help: publishHelp,
  async run({ options, deps }) {
    const observedAt = deps.clock.now().toISOString();
    const dryRun = options["dry-run"] === true;
    const tilesUrl = options["tiles-url"];
    let uptime: UptimeCheck | undefined;
    if (typeof tilesUrl === "string") {
      const environment = options.environment;
      if (typeof environment !== "string") {
        deps.stderr(
          "--environment is not set. Name the environment that the tiles check reads, such as --environment nonprod, then run the command again. Nothing is printed or posted.\n",
        );
        return 1;
      }
      if (!dryRun && deps.env.COCKPIT_PUBLISH !== "1") {
        deps.stderr(POST_OFF);
        return 1;
      }
      const check = await tilesCheckOf(
        tilesUrl,
        environment,
        observedAt,
        globalThis.fetch,
      );
      if (!check.ok) {
        return report(deps, check);
      }
      uptime = check;
    }
    const environment = options.environment;
    const mandates =
      typeof environment === "string"
        ? await mandatesRunOf({
            fs: deps.fs,
            root: await deps.root(),
            environment,
            observedAt,
            env: deps.env,
            fetch: globalThis.fetch,
            stderr: (text) => deps.stderr(text),
          })
        : undefined;
    if (dryRun) {
      return report(
        deps,
        await dryRunOf(
          deps.fs,
          await deps.root(),
          observedAt,
          uptime,
          mandates,
        ),
      );
    }
    if (deps.env.COCKPIT_PUBLISH !== "1") {
      deps.stderr(POST_OFF);
      return 1;
    }
    return report(
      deps,
      await publishInputOf({
        fs: deps.fs,
        root: await deps.root(),
        observedAt,
        env: deps.env,
        fetch: globalThis.fetch,
        uptime,
        mandates,
      }),
    );
  },
};

const UPTIME_POST_OFF =
  "The post step is off. Set COCKPIT_PUBLISH=1 to post the uptime field, or run harness cockpit uptime --dry-run to print it without posting.\n";

const uptime: Command = {
  summary:
    "print, or post, the uptime field of the log folder named by COCKPIT_LOG_DIR",
  options: { "dry-run": "boolean" },
  help: uptimeHelp,
  async run({ options, deps }) {
    const observedAt = deps.clock.now().toISOString();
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

function report(deps: CliDeps, outcome: Outcome): number {
  if (!outcome.ok) {
    for (const line of outcome.stderr) {
      deps.stderr(line);
    }
    return 1;
  }
  for (const line of outcome.stderr ?? []) {
    deps.stderr(line);
  }
  deps.stdout(outcome.stdout);
  return 0;
}

export const cockpitCommands: Record<string, Command> = { publish, uptime };
