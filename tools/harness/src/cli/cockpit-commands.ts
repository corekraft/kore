import { hostname } from "node:os";
import { join } from "node:path";
import {
  dryRunOf,
  dryRunUptimeOf,
  factoryPublishOf,
  lanePublishOf,
  limitedRunner,
  mandatesRunOf,
  postUptimeOf,
  publishInputOf,
  tilesCheckOf,
  type UptimeCheck,
  watchOf,
} from "../cockpit/index.js";
import type { CliDeps, Command } from "../runtime/index.js";
import { SessionRegistry, terminalsFor } from "../session/index.js";
import { acceptRunOf, report } from "./cockpit-commands-support.js";
import {
  factoryPublishHelp,
  lanePublishHelp,
  publishHelp,
  uptimeHelp,
  watchHelp,
} from "./cockpit-help.js";

const POST_OFF =
  "The post step is off. Set COCKPIT_PUBLISH=1 to post the snapshot, or run harness cockpit publish --dry-run to print it without posting.\n";

function platformOf(commit: string | boolean | undefined, deps: CliDeps) {
  return {
    commit: typeof commit === "string" ? commit : undefined,
    runner: deps.runner,
    fs: deps.fs,
  };
}

const publish: Command = {
  summary:
    "print, or post, the cockpit snapshot of each service that has a plan, with the outside tiles check of an environment when --tiles-url is given",
  options: {
    "dry-run": "boolean",
    "tiles-url": "string",
    environment: "string",
    "platform-commit": "string",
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
        await dryRunOf(deps.fs, await deps.root(), observedAt, uptime, {
          mandates,
          platform: platformOf(options["platform-commit"], deps),
        }),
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
        platform: platformOf(options["platform-commit"], deps),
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

const lanePublish: Command = {
  summary: "print, or post, the cockpit record of the lane undercurrent",
  options: {
    "dry-run": "boolean",
    "lanes-dir": "string",
    "accept-run": "string",
  },
  help: lanePublishHelp,
  async run({ options, deps }) {
    const named = options["lanes-dir"];
    const home = deps.env.HOME;
    if (typeof named !== "string" && !home) {
      deps.stderr(
        "HOME is not set. Pass --lanes-dir with the folder that holds the lane files.\n",
      );
      return 1;
    }
    const acceptRun = acceptRunOf(
      options["accept-run"],
      "cockpit-lane-post.yml",
      "lane-publish",
    );
    if (typeof acceptRun === "string") {
      deps.stderr(`${acceptRun}\n`);
      return 1;
    }
    const sessions = await SessionRegistry.open(deps);
    return report(
      deps,
      await lanePublishOf({
        fs: deps.fs,
        runner: deps.runner,
        clock: deps.clock,
        terminals: terminalsFor(deps),
        sessionOf: (name) => sessions.read(name),
        root: await deps.root(),
        env: deps.env,
        lanesDir: typeof named === "string" ? named : join(home!, "lanes"),
        dryRun: options["dry-run"] === true,
        ...(acceptRun === undefined ? {} : { acceptRun }),
      }),
    );
  },
};

const factoryPublish: Command = {
  summary: "print, or post, the cockpit record of the factory",
  options: { "dry-run": "boolean", "accept-run": "string" },
  help: factoryPublishHelp,
  async run({ options, deps }) {
    const home = deps.env.HOME;
    const acceptRun = acceptRunOf(
      options["accept-run"],
      "cockpit-factory-post.yml",
      "factory-publish",
    );
    if (typeof acceptRun === "string") {
      deps.stderr(`${acceptRun}\n`);
      return 1;
    }
    return report(
      deps,
      await factoryPublishOf({
        fs: deps.fs,
        runner: deps.runner,
        clock: deps.clock,
        terminals: terminalsFor(deps),
        fetch: globalThis.fetch,
        localHost: hostname(),
        root: await deps.root(),
        env: deps.env,
        ...(home === undefined ? {} : { lanesDir: join(home, "lanes") }),
        dryRun: options["dry-run"] === true,
        ...(acceptRun === undefined ? {} : { acceptRun }),
      }),
    );
  },
};

const watch: Command = {
  summary:
    "post the cockpit top line and the lane row each 4 minutes, until a hold file is in the lanes folder",
  options: { "lanes-dir": "string" },
  help: watchHelp,
  async run({ options, deps }) {
    const named = options["lanes-dir"];
    const home = deps.env.HOME;
    if (typeof named !== "string" && !home) {
      deps.stderr(
        "HOME is not set. Pass --lanes-dir with the folder that holds the lane files.\n",
      );
      return 1;
    }
    const lanesDir = typeof named === "string" ? named : join(home!, "lanes");
    const root = await deps.root();
    const runner = limitedRunner(deps.runner);
    const terminals = terminalsFor({ runner, env: deps.env });
    const lane = {
      fs: deps.fs,
      runner,
      clock: deps.clock,
      terminals,
      sessionOf: async (name: string) =>
        (await SessionRegistry.open({ ...deps, runner })).read(name),
      root,
      env: deps.env,
      lanesDir,
    };
    return watchOf({
      pid: process.pid,
      lanesDir,
      fs: deps.fs,
      runner,
      clock: deps.clock,
      publish: {
        factory: () =>
          factoryPublishOf({
            fs: deps.fs,
            runner,
            clock: deps.clock,
            terminals,
            fetch: globalThis.fetch,
            localHost: hostname(),
            root,
            env: deps.env,
            lanesDir,
            dryRun: false,
          }),
        lane: (staleMs) => lanePublishOf({ ...lane, dryRun: false, staleMs }),
      },
      stdout: (text) => deps.stdout(text),
      stderr: (text) => deps.stderr(text),
    });
  },
};

export const cockpitCommands: Record<string, Command> = {
  publish,
  uptime,
  "lane-publish": lanePublish,
  "factory-publish": factoryPublish,
  watch,
};
