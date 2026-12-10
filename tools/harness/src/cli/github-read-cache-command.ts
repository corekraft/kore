import { FlagError, environments, readOverlay } from "../flag/index.js";
import { pollReadCache, readCachePath } from "../ledger/index.js";
import {
  DEFAULT_REPOSITORY,
  REPOSITORY_OPTIONS,
  mainRoot,
  readRepository,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { root } from "./flag-command-helpers.js";

const FLAG = "github-read-cache";

const OFF = `${FLAG} is off, so poll-read-cache does nothing and writes no file. It turns on with harness flag activate ${FLAG} --environment local, after a recorded verification outcome or a waiver; then rerun.`;

const NO_MAIN =
  "poll-read-cache writes to the main checkout's .kore/state, and no main checkout was found. Run it inside a kore checkout, or set KORE_ROOT to its path.";

async function flagOn(context: CommandContext): Promise<boolean> {
  const base = await root(context);
  const { fs } = context.deps;
  if (!(await environments(fs, base)).includes("local")) {
    return false;
  }
  return (await readOverlay(fs, base, "local")).features[FLAG] === true;
}

function say(
  context: CommandContext,
  plain: string,
  body: Record<string, unknown>,
): void {
  context.deps.stdout(
    context.json ? `${JSON.stringify(body)}\n` : `${plain}\n`,
  );
}

function refuse(
  context: CommandContext,
  message: string,
  code: number,
): number {
  context.deps.stderr(
    context.json ? `${JSON.stringify({ error: message })}\n` : `${message}\n`,
  );
  return code;
}

const help: CommandHelp = {
  purpose:
    "Reads GitHub once for the open pull requests and the ready-for-agent issues, in one batched request, and writes them to the read cache file beside the stage ledger, stamped with the time the read started. A failed read leaves the file and its time as they were. It waits, when the last request was less than 10 seconds ago, so the requests make at most one each 10 seconds, for any number of sessions.",
  when: "When a reader that moves to the read cache needs the pull requests and issues as of the last poll.",
  whenNot:
    "When a reader needs a live answer, since the cache is only as new as its last poll.",
  flags: {
    repo: "The repository to read, as owner/name. Default: corekraft/kore.",
  },
  examples: [
    {
      command: "harness ledger poll-read-cache",
      shows: "one poll, then the time it read and what it holds",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the file was written, or github-read-cache is off and nothing ran",
    },
    {
      code: 1,
      meaning:
        "the poll failed, no main checkout was found, or the local flag overlay cannot be read; the file keeps its last time",
    },
    { code: 2, meaning: "--repo is not owner/name" },
  ],
  effects: {
    kind: "mutates",
    detail:
      "while github-read-cache is on, every poll writes .kore/state/github-read-cache.json.last-request in the main checkout, failed reads included, and writes .kore/state/github-read-cache.json only when the read succeeds; both under a lock; writes nothing on GitHub.",
  },
  seeAlso: ["ledger poll-github"],
};

export const pollReadCacheCommand: Command = {
  summary:
    "read GitHub's open pull requests and ready issues once into the read cache file; does nothing while github-read-cache is off",
  options: REPOSITORY_OPTIONS,
  help,
  async run(context) {
    let on: boolean;
    try {
      on = await flagOn(context);
    } catch (error) {
      if (error instanceof FlagError) {
        return refuse(context, error.message, 1);
      }
      throw error;
    }
    if (!on) {
      say(context, OFF, { polled: false, reason: OFF });
      return 0;
    }
    const repo = readRepository(context.options);
    if (!repo.ok) {
      return refuse(context, repo.error, 2);
    }
    const main = await mainRoot(context.deps);
    if (main === undefined) {
      return refuse(context, NO_MAIN, 1);
    }
    const path = readCachePath(main);
    const result = await pollReadCache({
      runner: context.deps.runner,
      clock: context.deps.clock,
      fs: context.deps.fs,
      repo: repo.value ?? DEFAULT_REPOSITORY,
      path,
    });
    if (!result.ok) {
      return refuse(context, result.message, 1);
    }
    const { polledAt, pulls, readyIssues } = result.cache;
    say(
      context,
      `polled GitHub at ${polledAt}: ${pulls.length} open pull request(s) and ${readyIssues.length} ready issue(s), written to ${path}`,
      { polledAt, pulls: pulls.length, readyIssues: readyIssues.length, path },
    );
    return 0;
  },
};
