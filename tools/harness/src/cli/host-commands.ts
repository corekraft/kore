import {
  HostUpdateReadError,
  JUDGE_APP,
  MAIN_BRANCH,
  judgeRange,
  readCommitFacts,
  type CommitVerdict,
  type RangeVerdict,
} from "../host-update/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";

const ACCEPTED = 0;
const HELD = 1;
const REFUSED = 2;

function refuse({ json, deps }: CommandContext, message: string): number {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return REFUSED;
}

function commitLine(commit: CommitVerdict): string {
  if (!commit.held) {
    return `accepted ${commit.sha}\n`;
  }
  return `held ${commit.sha}: ${commit.reasons.join("; ")}\n`;
}

export function acceptReport(verdict: RangeVerdict): string {
  const hostCommits = verdict.commits.filter((commit) => commit.hostInput);
  if (hostCommits.length === 0) {
    return "No commit changes a host input. Nothing to apply.\n";
  }
  const lines = hostCommits.map(commitLine).join("");
  if (verdict.accepted) {
    return `${lines}Host update accepted: ${verdict.head ?? "none"} is the head the root apply may apply.\n`;
  }
  return `${lines}Host update held: ${verdict.held.length} commit(s) hold the range. The host stays where it is until each one is cleared.\n`;
}

const acceptHelp: CommandHelp = {
  purpose:
    "Judges the commits of main since the applied commit against the accept rule of the host update decision, and reports what the rule accepts or holds. A commit that changes a host input is accepted only when a pull request merged by the judge's app put it on main and the required checks are green on it, when it changes only an allowed role, when it does not change a check workflow with a host input, when it has one parent, when it writes no symlink or submodule in a host input, and when GitHub answers in full. One held commit holds the whole range. Each held commit is named with its reasons.",
  when: "Before the host update applies anything, or to see what the rule holds over the history of main.",
  whenNot:
    "To apply a change to the host. This command only reports the rule's verdict; it applies nothing.",
  flags: {
    since:
      "the applied commit; judge commits after it. Without it, the whole first-parent history of main is judged.",
    main: `the ref of main to read, origin/${MAIN_BRANCH} by default. The command fetches nothing; fetch first if the ref is stale.`,
    judge: `the login of the app that merges for the judge, ${JUDGE_APP} by default`,
    check:
      "a required check name that every host input commit must have green on it. Repeat the flag for each name. Pass the names the host installs, not names the commit reports.",
  },
  examples: [
    {
      command:
        "harness host accept --since <applied> --check check --check full",
      shows:
        "each host input commit as accepted or held with its reasons, and whether the range is accepted",
    },
    {
      command: "harness host accept --json --check check --check full",
      shows: "the verdict as one JSON object with the head and every commit",
    },
  ],
  exits: [
    {
      code: 0,
      meaning: "the range is accepted, or no commit changes a host input",
    },
    {
      code: 1,
      meaning: "the range is held; each held commit and its reasons are listed",
    },
    {
      code: 2,
      meaning:
        "a usage error, a failed read, a shallow clone, or a first-parent history that does not run unbroken from --since to main: nothing is reported as accepted",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads git history and GitHub's read-only API; changes nothing and reaches no host",
  },
  seeAlso: [],
};

const accept: Command = {
  summary:
    "report what the host update accept rule accepts or holds over the history of main",
  options: {
    since: "string",
    main: "string",
    judge: "string",
    check: "list",
  },
  help: acceptHelp,
  async run(context) {
    const { deps, options, lists, json } = context;
    const checks = lists?.["check"] ?? [];
    if (checks.length === 0) {
      return refuse(
        context,
        "Name each required check with --check <name>. The names come from the host, not from the commit under review.",
      );
    }
    const main =
      typeof options["main"] === "string"
        ? options["main"]
        : `origin/${MAIN_BRANCH}`;
    const judge =
      typeof options["judge"] === "string" ? options["judge"] : JUDGE_APP;
    const since =
      typeof options["since"] === "string" ? options["since"] : undefined;
    let commits;
    try {
      commits = await readCommitFacts(
        deps.runner,
        await deps.root(),
        since === undefined ? { main } : { main, since },
      );
    } catch (error) {
      if (error instanceof HostUpdateReadError) {
        return refuse(context, error.message);
      }
      throw error;
    }
    const verdict = judgeRange({ commits, requiredChecks: checks, judge });
    deps.stdout(json ? `${JSON.stringify(verdict)}\n` : acceptReport(verdict));
    return verdict.accepted ? ACCEPTED : HELD;
  },
};

export const hostCommands: Record<string, Command> = { accept };
