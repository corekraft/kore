import {
  JudgeError,
  hasSentBack,
  originRepoOf,
  recordSendBackEvent,
  requireJudge,
  sendBackBody,
  sendBackLabel,
  sendBackLedgerOf,
} from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";
import { signedBody } from "../sender/index.js";
import { FAILED } from "./output.js";
import type { Refusal } from "./spawn-hc-gate.js";

export const CONFLICT_TEXT =
  "The branch conflicts with main. Merge `origin/main` into the branch, push, and rerun `harness pr evidence`.";

const COMMAND = "session spawn";
const CONFLICTING = "CONFLICTING";
const RERUN = "harness session spawn --role judge";

type Deps = Pick<
  CliDeps,
  | "env"
  | "runner"
  | "root"
  | "stderr"
  | "bundleUrl"
  | "fs"
  | "clock"
  | "ids"
  | "processes"
  | "cwd"
>;

interface PrState {
  headRefOid: string;
  mergeable: string;
  comments: { body: string }[];
}

function commentsOf(value: unknown): { body: string }[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const bodies = value.map((item: unknown) =>
    typeof item === "object" && item !== null
      ? (item as Record<string, unknown>)["body"]
      : undefined,
  );
  return bodies.every((body) => typeof body === "string")
    ? bodies.map((body) => ({ body: body as string }))
    : undefined;
}

function stateOf(stdout: string): PrState | undefined {
  let view: unknown;
  try {
    view = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (typeof view !== "object" || view === null) {
    return undefined;
  }
  const { headRefOid, mergeable, comments } = view as Record<string, unknown>;
  const listed = commentsOf(comments);
  return typeof headRefOid === "string" &&
    typeof mergeable === "string" &&
    listed !== undefined
    ? { headRefOid, mergeable, comments: listed }
    : undefined;
}

function refusalOf(error: unknown): Refusal {
  if (error instanceof JudgeError) {
    return { error: error.message, code: FAILED };
  }
  throw error;
}

export async function judgeConflictRefusal(
  deps: Deps,
  role: string,
  pr: string | boolean | undefined,
): Promise<Refusal | undefined> {
  if (role !== "judge" || typeof pr !== "string") {
    return undefined;
  }
  const root = await deps.root();
  let repo: string;
  try {
    repo = await originRepoOf(deps);
  } catch (error) {
    return refusalOf(error);
  }
  const read = await deps.runner.run(
    "gh",
    [
      "pr",
      "view",
      pr,
      "--repo",
      repo,
      "--json",
      "headRefOid,mergeable,comments",
    ],
    { cwd: root },
  );
  const state = read.code === 0 ? stateOf(read.stdout) : undefined;
  if (state === undefined) {
    deps.stderr(
      `Could not read the merge state of the pull request given to --pr ${pr} (${read.stderr.trim() || "gh printed no error text"}), so the judge starts without the conflict check. Check \`gh auth status\` and the number given to --pr.\n`,
    );
    return undefined;
  }
  if (state.mergeable !== CONFLICTING) {
    return undefined;
  }
  return await sendConflictBack(deps, { root, repo, pr, state });
}

async function sendConflictBack(
  deps: Deps,
  target: { root: string; repo: string; pr: string; state: PrState },
): Promise<Refusal> {
  const { root, repo, pr, state } = target;
  try {
    await requireJudge(deps, "send back");
  } catch (error) {
    const refused = refusalOf(error);
    return { ...refused, error: `${CONFLICT_TEXT} ${refused.error}` };
  }
  const alreadyPosted = hasSentBack(
    { comments: state.comments, headSha: state.headRefOid },
    CONFLICT_TEXT,
  );
  if (!alreadyPosted) {
    const posted = await postConflict(deps, {
      root,
      repo,
      pr,
      head: state.headRefOid,
    });
    if (posted !== undefined) {
      return posted;
    }
  }
  try {
    await recordSendBackEvent(
      await sendBackLedgerOf(deps),
      deps.clock,
      {
        pr: Number(pr),
        label: sendBackLabel(CONFLICT_TEXT, state.headRefOid),
        category: "conflict",
      },
      RERUN,
    );
  } catch (error) {
    return refusalOf(error);
  }
  return { error: CONFLICT_TEXT, code: FAILED };
}

async function postConflict(
  deps: Deps,
  target: { root: string; repo: string; pr: string; head: string },
): Promise<Refusal | undefined> {
  const signed = signedBody(
    deps.env,
    COMMAND,
    sendBackBody(CONFLICT_TEXT, target.head),
  );
  if ("error" in signed) {
    return { error: signed.error, code: FAILED };
  }
  const posted = await deps.runner.run(
    "gh",
    ["pr", "comment", target.pr, "--repo", target.repo, "--body", signed.body],
    { cwd: target.root },
  );
  if (posted.code !== 0) {
    return {
      error: `gh pr comment failed for the pull request given to --pr ${target.pr}: ${posted.stderr.trim()}. Check \`gh auth status\` and the number given to --pr, then rerun \`${RERUN}\`.`,
      code: FAILED,
    };
  }
  return undefined;
}
