import { resolve } from "node:path";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import {
  mainRoot,
  type CliDeps,
  type Command,
  type CommandHelp,
} from "../runtime/index.js";
import { describeUpdateFailure, selfUpdater } from "./orchestrate-tick-loop.js";

const selfUpdateHelp: CommandHelp = {
  purpose:
    "Runs one self-update pass without the tick: when the checkout is on a clean main and origin/main is ahead by a fast-forward, it pulls and runs mise run harness-build, so the next harness process runs the new bundle.",
  when: "On a host that does not run the tick, such as kore-agents, to keep main and the bundle current.",
  whenNot:
    "When the checkout is on another branch or has uncommitted changes: the pass then changes nothing and says why.",
  flags: {},
  examples: [
    {
      command: "harness orchestrate self-update",
      shows:
        "nothing when main is current, or the commit main was updated to and that the bundle was rebuilt",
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
      meaning: "git or mise is not on PATH, or the ledger could not be written",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "runs git pull --ff-only and mise run harness-build in this checkout, and appends a tick.self-update-failed event to the main checkout's ledger when the build fails. It reads no flag.",
  },
  seeAlso: ["orchestrate tick"],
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

export const selfUpdateCommand: Command = {
  summary: "Pulls main and rebuilds the harness bundle without the tick.",
  help: selfUpdateHelp,
  run: (context) => updateOnce(context.deps),
};
