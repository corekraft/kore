import {
  gatherReleaseFacts,
  JudgeError,
  proveRelease,
  type ReleaseProof,
} from "../judge/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";

const USAGE = "Run `harness judge release-proof <pr> [--json]`.";
const DECISIONS =
  "Plan 21: Undercurrent, the canary tenant (tracking) (https://github.com/corekraft/kore/issues/3481)";

const rerun = (pr: number): string =>
  `rerun \`harness judge release-proof ${pr}\``;

function ghIn(context: CommandContext, root: string, pr: number) {
  return async (args: readonly string[]): Promise<string> => {
    const done = await context.deps.runner.run("gh", args, { cwd: root });
    if (done.code !== 0) {
      throw new JudgeError(
        `gh api ${args.find((arg) => arg.startsWith("repos/"))} failed: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then ${rerun(pr)}.`,
      );
    }
    return done.stdout;
  };
}

function textOf(pr: number, proof: ReleaseProof): string {
  return proof.ok
    ? `pass: PR #${pr} holds only its release in ${proof.paths.join(" and ")}\n`
    : `fail: PR #${pr}, rule ${proof.rule}: ${proof.reason}\nnext: do not merge or release it, and do not edit it to fit the proof. Correct the cause, or ask for a decision on ${DECISIONS}, then ${rerun(pr)}.\n`;
}

async function runReleaseProof(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, USAGE);
    const root = await deps.root();
    const repo = await repoOf(context);
    const proof = proveRelease(
      await gatherReleaseFacts(ghIn(context, root, pr), repo, pr),
    );
    deps.stdout(
      json ? `${JSON.stringify({ pr, ...proof })}\n` : textOf(pr, proof),
    );
    return proof.ok ? 0 : 1;
  } catch (error) {
    return failed(context, error);
  }
}

const releaseProofHelp: CommandHelp = {
  purpose:
    "Runs the release content proof on a release-please pull request, open or merged: its origin, its two changed files, its release base, its version and notes, and its title and body, all derived from the commits since the last release. It prints pass, or the first rule that fails and why. The rules are numbered as in Part A of the ticket to land a release pull request through the judge gates (https://github.com/corekraft/kore/issues/3837). It reads no flag and runs the same with every flag off.",
  when: "When a release pull request, one with the head release-please--branches--main, is to be checked before it merges, or after a merge to see whether it may be released.",
  whenNot:
    "For any other pull request, use judge precheck. This command is no gate: it approves, merges and releases nothing, and does not read the pull request's checks.",
  flags: {},
  operand: "The pull request number, a positive whole number.",
  examples: [
    {
      command: "harness judge release-proof 3802",
      shows:
        "pass, or the first rule that fails, for release pull request 3802",
    },
    {
      command: "harness judge release-proof 3802 --json",
      shows:
        "the same result as one JSON object with pr, ok, and rule and reason or paths",
    },
  ],
  exits: [
    { code: 0, meaning: "every rule holds" },
    {
      code: 1,
      meaning:
        "a rule fails, or the command was refused: a missing or invalid PR number, or GitHub could not be read; the output names the rule or stderr names the fix",
    },
    {
      code: 2,
      meaning:
        "a usage error: a flag the command does not declare, a second operand, or a flag with no value",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads the pull request, its commits, files, tag and main, and the activity log of the release branch, from GitHub through gh api; it writes nothing, on GitHub or locally",
  },
  seeAlso: ["judge precheck", "judge diff"],
};

export const releaseProofCommands: Record<string, Command> = {
  "release-proof": {
    summary:
      "prove that a release pull request holds only its release, or name the first rule that fails",
    operand: "pr",
    options: {},
    help: releaseProofHelp,
    run: runReleaseProof,
  },
};
