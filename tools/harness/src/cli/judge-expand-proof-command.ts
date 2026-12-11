import {
  LOCAL_ENVIRONMENT,
  proofEnvironments,
  readOverlay,
} from "../flag/index.js";
import { isJudgeAccount, JudgeError, localFlagOn } from "../judge/index.js";
import {
  bundleMainRoot,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { expandProofRefusals } from "./judge-expand-proof-facts.js";
import { flagRefusals, refusalsOf } from "./judge-expand-proof-flags.js";
import { FAILED, failed, prNumber, repoOf } from "./judge-shared.js";

export const EXPAND_PROOF_FLAG = "judge-expand-proof";

const USAGE = "Run `harness judge expand-proof <pr>`.";
const MAIN_NOT_FOUND =
  "Cannot find the main checkout from the harness bundle's location, so the flag cannot be read. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.";
const FLAG_OFF = `The ${EXPAND_PROOF_FLAG} flag is off in the local overlay, so no expand proof was posted. Turn it on after its local outcome is recorded, with \`harness flag activate\`.`;

function ghIn(context: CommandContext, root: string, pr: number) {
  return async (args: readonly string[]): Promise<string> => {
    const done = await context.deps.runner.run("gh", args, { cwd: root });
    if (done.code !== 0) {
      throw new JudgeError(
        `gh ${args.join(" ")} failed: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun \`harness judge expand-proof ${pr}\`.`,
      );
    }
    return done.stdout;
  };
}

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function unreadableComments(pr: number): JudgeError {
  return new JudgeError(
    `gh returned unreadable output for the comments of expand PR #${pr}. Check \`gh auth status\`, then rerun \`harness judge expand-proof ${pr}\`.`,
  );
}

function isProofBy(comment: unknown, pr: number): boolean {
  if (!isRecord(comment) || !isRecord(comment["author"])) {
    return false;
  }
  const login = comment["author"]["login"];
  const body = comment["body"];
  return (
    typeof login === "string" &&
    isJudgeAccount(login) &&
    typeof body === "string" &&
    body.split("\n").some((line) => line.trim() === `Expand proof: #${pr}`)
  );
}

async function judgePosted(
  api: (args: readonly string[]) => Promise<string>,
  repo: string,
  pr: number,
): Promise<boolean> {
  const text = await api([
    "pr",
    "view",
    String(pr),
    "--repo",
    repo,
    "--json",
    "comments",
  ]);
  let view: unknown;
  try {
    view = JSON.parse(text);
  } catch {
    throw unreadableComments(pr);
  }
  if (!isRecord(view) || !Array.isArray(view["comments"])) {
    throw unreadableComments(pr);
  }
  return view["comments"].some((comment) => isProofBy(comment, pr));
}

function refusalText(pr: number, refusals: readonly string[]): string {
  const lines = refusals.map((refusal) => `refused: ${refusal}\n`);
  return `${lines.join("")}nothing was posted on expand PR #${pr}.\n`;
}

async function postProof(
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
): Promise<void> {
  const { deps } = context;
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
      `gh pr comment failed for expand PR #${pr}: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun \`harness judge expand-proof ${pr}\`.`,
    );
  }
}

async function runExpandProof(context: CommandContext): Promise<number> {
  const { deps } = context;
  try {
    const pr = prNumber(context.operand, USAGE);
    const main = await bundleMainRoot(deps);
    if (main === undefined) {
      throw new JudgeError(MAIN_NOT_FOUND);
    }
    if (!(await localFlagOn(deps.fs, main, EXPAND_PROOF_FLAG))) {
      throw new JudgeError(FLAG_OFF);
    }
    const root = await deps.root();
    const repo = await repoOf(context);
    const api = ghIn(context, root, pr);
    const names = await proofEnvironments(
      deps.fs,
      main,
      await readOverlay(deps.fs, main, LOCAL_ENVIRONMENT),
    );
    const refusals = [
      ...(await expandProofRefusals(api, repo, pr)),
      ...refusalsOf(pr, await flagRefusals(api, repo, pr, names)),
    ];
    if (refusals.length > 0) {
      deps.stdout(refusalText(pr, refusals));
      return FAILED;
    }
    if (await judgePosted(api, repo, pr)) {
      deps.stdout(`already posted: Expand proof: #${pr} on expand PR #${pr}\n`);
      return 0;
    }
    await postProof(context, root, repo, pr);
    deps.stdout(`posted: Expand proof: #${pr} on expand PR #${pr}\n`);
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

const expandProofHelp: CommandHelp = {
  purpose:
    "Posts the line `Expand proof: #N` on expand PR N, the proof that a contract's expand step is in place, once every fact about the expand PR reads as proven: the PR is merged into main; the check run named check from github-actions succeeded on its merge commit; every file it added still exists on main; and each flag it adds to the flag catalog has a confirmed local verification outcome recorded on main. A fact that fails, or that GitHub's answer cannot be read for, posts nothing and prints each refusal with its fix. It reads the judge-expand-proof flag from the main checkout's local overlay and is refused while that flag is off.",
  when: "For the judge, when a contract's precheck reports a missing expand proof for the expand PR named by its Expand step line, and that expand PR is merged.",
  whenNot:
    "For an expand PR that is not merged yet, or for any other pull request. Use judge precheck to read a contract's verdict.",
  flags: {},
  operand: "The expand pull request number, a positive whole number.",
  examples: [
    {
      command: "harness judge expand-proof 4370",
      shows:
        "Expand proof: #4370 posted on expand PR #4370, or each refusal and the note that nothing was posted",
    },
  ],
  exits: [
    { code: 0, meaning: "every fact holds, and the proof comment is posted" },
    {
      code: 1,
      meaning:
        "a fact is refused or cannot be read, the flag is off, or gh could not post the comment; the output names the fix, and nothing was posted",
    },
    {
      code: 2,
      meaning:
        "a usage error: a missing or invalid PR number, a second operand, or a flag the command does not declare",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads the expand PR, its files, its check runs, main and the outcome records through gh api; posts one comment on the expand PR through gh pr comment, only when every fact holds; merges and approves nothing",
  },
  seeAlso: ["judge precheck", "judge release-proof"],
};

export const expandProofCommands: Record<string, Command> = {
  "expand-proof": {
    summary:
      "post the expand proof on an expand PR once its facts hold, or name the first fact that fails",
    operand: "pr",
    options: {},
    help: expandProofHelp,
    run: runExpandProof,
  },
};
