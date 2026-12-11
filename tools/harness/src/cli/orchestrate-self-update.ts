import { resolve } from "node:path";
import { DEFAULT_LEDGER, Ledger, pollEvery } from "../ledger/index.js";
import {
  mainRoot,
  type CliDeps,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { bundleFile, parseEvery, runRound } from "./child-rounds.js";
import { describeUpdateFailure, selfUpdater } from "./orchestrate-tick-loop.js";

const NO_JSON =
  "orchestrate self-update prints plain lines and cannot take --json. Drop --json, and read the tick.self-update-failed events in the ledger for a failure that needs a machine-readable record.\n";

const QUIET_ROUND = "nothing to update";

const selfUpdateHelp: CommandHelp = {
  purpose:
    "Runs one self-update pass without the tick: when the checkout is on a clean main and origin/main is ahead by a fast-forward, it pulls and runs mise run harness-build, so the next harness process runs the new bundle.",
  when: "On a host that does not run the tick, such as kore-agents, to keep main and the bundle current. Add --every to repeat the pass on a period.",
  whenNot:
    "When the checkout is on another branch or has uncommitted changes: the pass then changes nothing and says why. Do not run it to restart a long-running loop; a loop that starts each round as a child process needs no restart.",
  flags: {
    every:
      "Repeats the pass every this many seconds, a whole number, until the process is stopped. Each round runs as a new child process of the bundle, so a rebuilt bundle runs from the next round on. A round prints one line, a failed round prints `poll failed:` with its reason, and the loop goes on. Default: one pass, then exit.",
  },
  examples: [
    {
      command: "harness orchestrate self-update",
      shows:
        "nothing when main is current, or the commit main was updated to and that the bundle was rebuilt",
    },
    {
      command: "harness orchestrate self-update --every 300",
      shows:
        "one line every five minutes until stopped: the update that ran, or that there was nothing to update",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the pass ran, whether or not it updated: a step that failed is reported on stderr, recorded as a tick.self-update-failed event, and retried on the next pass",
    },
    {
      code: 1,
      meaning:
        "git or mise is not on PATH, the ledger could not be written, or --every has no bundle file to start",
    },
    {
      code: 2,
      meaning: "--every is not a whole number of seconds, or --json is given",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "runs git pull --ff-only and mise run harness-build in this checkout, and appends a tick.self-update-failed event to the main checkout's ledger when the build fails. It reads no feature flag. It prints plain lines and refuses --json, since the pass reports through text.",
  },
  seeAlso: ["orchestrate tick", "ledger poll-github"],
};

async function updateOnce(deps: CliDeps): Promise<number> {
  const root = await deps.root();
  const main = (await mainRoot(deps)) ?? root;
  const ledger = new Ledger(
    deps.fs,
    deps.clock,
    deps.ids,
    resolve(main, DEFAULT_LEDGER),
  );
  try {
    await selfUpdater(deps, root, ledger).run();
    return 0;
  } catch (error) {
    deps.stderr(describeUpdateFailure(error));
    return 1;
  }
}

async function updateEvery(
  deps: CliDeps,
  bundle: string,
  everyMs: number,
): Promise<void> {
  await pollEvery({
    everyMs,
    clock: deps.clock,
    poll: async () => {
      const round = await runRound(deps, bundle, [
        "orchestrate",
        "self-update",
      ]);
      if (round.code !== 0) {
        return {
          ok: false,
          message: `the round exited with code ${round.code}: ${round.stderr.trim()}`,
        };
      }
      if (round.stderr !== "") {
        deps.stderr(round.stderr);
      }
      return { ok: true, summary: round.stdout.trim() || QUIET_ROUND };
    },
    log: (line) => deps.stdout(`${line}\n`),
  });
}

async function run(context: CommandContext): Promise<number> {
  const { deps, options } = context;
  if (context.json) {
    deps.stderr(NO_JSON);
    return 2;
  }
  const every = parseEvery(options["every"]);
  if (every === undefined) {
    return updateOnce(deps);
  }
  if ("error" in every) {
    deps.stderr(`${every.error}\n`);
    return 2;
  }
  const bundle = bundleFile(deps);
  if (bundle === undefined) {
    deps.stderr(
      `--every starts each round as a child process of the harness bundle, and this run has no bundle file. Run it through skills/bin/harness.mjs, such as node skills/bin/harness.mjs orchestrate self-update --every ${Number(options["every"])}.\n`,
    );
    return 1;
  }
  await updateEvery(deps, bundle, every.ms);
  return 0;
}

export const selfUpdateCommand: Command = {
  summary:
    "Pulls main and rebuilds the harness bundle without the tick, once or every period.",
  options: { every: "string" },
  help: selfUpdateHelp,
  run,
};
