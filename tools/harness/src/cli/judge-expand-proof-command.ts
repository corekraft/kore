import { JudgeError, localFlagOn } from "../judge/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { flagRefusals } from "./judge-expand-proof-flags.js";
import { expandProofRefusals, type Api } from "./judge-expand-proof-facts.js";
import { failed, prNumber, repoOf } from "./judge-shared.js";

const USAGE = "Run `harness judge expand-proof <expand-pr> [--json]`.";
const EXPAND_PROOF_FLAG = "judge-expand-proof";

function apiOf(context: CommandContext, root: string, pr: number): Api {
  return async (args) => {
    const done = await context.deps.runner.run("gh", [...args], { cwd: root });
    if (done.code !== 0) {
      throw new JudgeError(
        `gh ${args.slice(0, 2).join(" ")} failed for the expand PR: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun \`harness judge expand-proof ${pr}\`.`,
      );
    }
    return done.stdout;
  };
}

function offRefusal(pr: number): string {
  return `The ${EXPAND_PROOF_FLAG} flag is off in the local overlay, so judge expand-proof posts nothing. Only \`harness flag activate\` turns it on, after its local verification is recorded on main; then rerun \`harness judge expand-proof ${pr}\`.`;
}

async function runExpandProof(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, USAGE);
    const root = await deps.root();
    if (!(await localFlagOn(deps.fs, root, EXPAND_PROOF_FLAG))) {
      throw new JudgeError(offRefusal(pr));
    }
    const repo = await repoOf(context);
    const api = apiOf(context, root, pr);
    const refusals = [
      ...(await expandProofRefusals(api, repo, pr)),
      ...(await flagRefusals(api, repo, pr)),
    ];
    if (refusals.length > 0) {
      throw new JudgeError(
        `Expand proof refused, so nothing was posted. ${refusals.join(" ")}`,
      );
    }
    const signed = signedBody(
      deps.env,
      "judge expand-proof",
      `Expand proof: #${pr}`,
    );
    if ("error" in signed) {
      throw new JudgeError(signed.error);
    }
    const done = await deps.runner.run(
      "gh",
      ["pr", "comment", String(pr), "--repo", repo, "--body", signed.body],
      { cwd: root },
    );
    if (done.code !== 0) {
      throw new JudgeError(
        `gh pr comment failed for the expand PR: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun \`harness judge expand-proof ${pr}\`.`,
      );
    }
    deps.stdout(
      json
        ? `${JSON.stringify({ expandPr: pr, posted: true })}\n`
        : "expand proof posted on the expand PR\n",
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

export const expandProofHelp: CommandHelp = {
  purpose:
    "Posts the expand proof of an expand step: the line `Expand proof: #<expand-pr>` as a comment on that expand PR, signed with the pane's sender line. It posts only after it reads on GitHub that the expand PR is merged into main; that the check run named check from github-actions on its merge commit succeeded; that every file it added is still on main; that it can read the patch of the flag catalog and that each flag the patch adds has a confirmed local verification outcome recorded in an idea record on main. A fact it cannot read, or one that fails, refuses and posts nothing. While the judge-expand-proof flag is off in the local overlay, it refuses before it reads any fact.",
  when: "For the judge, on a contract whose precheck reports a missing expand proof, once the expand PR is merged and its facts hold.",
  whenNot:
    "Not for an idea issue or for the contract PR: the proof goes on the expand PR only.",
  flags: {},
  operand: "The expand PR number, a positive whole number.",
  examples: [
    {
      command: "harness judge expand-proof 4370",
      shows:
        "posts the line `Expand proof: #4370` on the expand PR once its facts hold",
    },
    {
      command: "harness judge expand-proof 4370 --json",
      shows: "the same, printed as one JSON object",
    },
  ],
  exits: [
    { code: 0, meaning: "the expand proof is posted on the expand PR" },
    {
      code: 1,
      meaning:
        "refused: the judge-expand-proof flag is off, a fact fails or cannot be read, the pane's sender line cannot be signed, or gh could not post the comment; stderr names the fix",
    },
    {
      code: 2,
      meaning:
        "a usage error: a flag the command does not declare, a second operand, or no operand",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "posts one comment on the expand PR, signed with the pane's sender line, unless a fact fails; nothing is merged, approved or recorded in the ledger",
  },
  seeAlso: ["judge precheck", "judge send-back"],
};

export const expandProofCommand: Command = {
  summary:
    "post the expand proof on a merged expand PR, once its facts hold on GitHub",
  operand: "expand-pr",
  options: {},
  help: expandProofHelp,
  run: runExpandProof,
};

export const expandProofCommands: Record<string, Command> = {
  "expand-proof": expandProofCommand,
};
