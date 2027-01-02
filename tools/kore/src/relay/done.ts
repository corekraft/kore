import { CommandError, type Runner } from "../runtime/index.js";
import { readHandoff } from "./handoff.js";

const REPOSITORY = "corekraft/kore";
const PROOF_LOGINS = ["kore-writer"];
const TRUSTED = ["OWNER", "MEMBER", "COLLABORATOR"];
const PROOF_LINE = /^Runtime proof of head ([0-9a-f]{40})$/;
const SENDER_PREFIX = "sender: ";

export interface FinishSliceInput {
  readonly slice: number;
  readonly repoRoot: string;
}

export type FinishSliceResult =
  | { readonly finished: true; readonly pr: number; readonly head: string }
  | {
      readonly finished: false;
      readonly missing: readonly string[];
      readonly reason: string;
    };

interface Comment {
  readonly author?: { readonly login?: string };
  readonly authorAssociation?: string;
  readonly body?: string;
  readonly url?: string;
}

interface Pull {
  readonly number: number;
  readonly headRefOid: string;
  readonly body: string;
  readonly comments: readonly Comment[];
}

async function gh(
  runner: Runner,
  args: readonly string[],
  repoRoot: string,
  slice: number,
  outcome: string,
): Promise<string> {
  try {
    const call = [...args, "--repo", REPOSITORY];
    return (await runner.run("gh", call, { cwd: repoRoot })).stdout;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    const command = `gh ${args.slice(0, 2).join(" ")}`;
    throw new Error(
      `${command} failed for issue ${slice}: ${error.message}. ${outcome}`,
    );
  }
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function firstLine(comment: Comment): string {
  const lines = (comment.body ?? "").split(/\r?\n/).map((line) => line.trim());
  return (lines[0]?.startsWith(SENDER_PREFIX) ? lines[1] : lines[0]) ?? "";
}

function findProof(pull: Pull): Comment | undefined {
  return pull.comments.find((comment) => {
    const login = comment.author?.login ?? "";
    const association = comment.authorAssociation ?? "";
    return (
      (TRUSTED.includes(association) || PROOF_LOGINS.includes(login)) &&
      PROOF_LINE.exec(firstLine(comment))?.[1] === pull.headRefOid
    );
  });
}

export async function finishSlice(
  input: FinishSliceInput,
  runner: Runner,
): Promise<FinishSliceResult> {
  const { slice, repoRoot } = input;
  if (!Number.isInteger(slice) || slice < 1) {
    throw new Error(
      `A slice is the whole number of its issue, not ${slice}. Pass the number in the issue's link.`,
    );
  }
  const retry = `Nothing was posted or closed. Run kore relay done --slice ${slice} again after the fix.`;
  const issue = parse(
    await gh(
      runner,
      ["issue", "view", String(slice), "--json", "title,state,comments"],
      repoRoot,
      slice,
      retry,
    ),
  ) as { title?: unknown; state?: unknown; comments?: unknown } | undefined;
  if (
    typeof issue?.title !== "string" ||
    typeof issue.state !== "string" ||
    !Array.isArray(issue.comments)
  ) {
    throw new Error(
      `gh printed no title, state or comments for issue ${slice}. Run gh issue view ${slice} --json title,state,comments to see its output. Nothing was posted or closed.`,
    );
  }
  if (issue.state !== "OPEN") {
    throw new Error(
      `Issue ${slice} is ${issue.state}, so its slice already finished. Nothing was posted or closed. Check the issue with gh issue view ${slice}.`,
    );
  }
  const pulls = parse(
    await gh(
      runner,
      [
        "pr",
        "list",
        "--state",
        "merged",
        "--search",
        String(slice),
        "--limit",
        "50",
        "--json",
        "number,headRefOid,body,comments",
      ],
      repoRoot,
      slice,
      retry,
    ),
  );
  if (!Array.isArray(pulls)) {
    throw new Error(
      `gh printed no list of merged pull requests for issue ${slice}. Run gh pr list --state merged --search ${slice} to see its output. Nothing was posted or closed.`,
    );
  }
  const pull = (pulls as Pull[]).find((item) =>
    item.body.split(/\r?\n/).some((line) => line.trim() === `Refs #${slice}`),
  );
  const proof = pull && findProof(pull);
  const handoff = await readHandoff(repoRoot, slice, issue.title);

  const missing: string[] = [];
  const reasons: string[] = [];
  if (!pull) {
    missing.push("merge", "proof");
    reasons.push(
      `No merged pull request has the line Refs #${slice}. Wait until the judge merges it, then run kore relay done --slice ${slice} again.`,
    );
  } else if (!proof) {
    missing.push("proof");
    reasons.push(
      `Pull request ${pull.number} is merged at head ${pull.headRefOid}, with no runtime proof of that head. Post a comment whose first line is Runtime proof of head ${pull.headRefOid}, then run kore relay done --slice ${slice} again.`,
    );
  }
  if (handoff === undefined) {
    missing.push("handoff");
    reasons.push(
      `No handoff is kept for issue ${slice}. Keep the handoff of this turn, 1,000 characters at most, then run kore relay done --slice ${slice} again.`,
    );
  }
  if (!pull || !proof || handoff === undefined) {
    return { finished: false, missing, reason: reasons.join(" ") };
  }

  const body = [
    "Finished by its agent with kore relay done. The merge, the runtime proof and the handoff were checked.",
    "",
    `Merged pull request: https://github.com/${REPOSITORY}/pull/${pull.number}`,
    `Runtime proof: ${proof.url ?? "on the pull request"}`,
    `Head commit: ${pull.headRefOid}`,
    "",
    "Handoff:",
    handoff,
  ].join("\n");
  const posted = (issue.comments as Comment[]).some((comment) =>
    (comment.body ?? "").includes(`Head commit: ${pull.headRefOid}`),
  );
  if (!posted) {
    await gh(
      runner,
      ["issue", "comment", String(slice), "--body", body],
      repoRoot,
      slice,
      retry,
    );
  }
  await gh(
    runner,
    ["issue", "close", String(slice), "--reason", "completed"],
    repoRoot,
    slice,
    `The comment is posted and the issue is still open. Run kore relay done --slice ${slice} again: it posts no second comment.`,
  );
  return { finished: true, pr: pull.number, head: pull.headRefOid };
}
