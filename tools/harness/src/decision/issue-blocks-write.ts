import type { Runner } from "../runtime/index.js";
import {
  blockMismatch,
  ISSUE_BODY_LIMIT,
  spliceBlocks,
  type IssueBlock,
} from "./issue-blocks.js";

export interface BlockTarget {
  readonly repo: string;
  readonly issue: number;
  readonly cwd: string;
}

export type WriteResult =
  | { readonly ok: true; readonly body: string }
  | { readonly ok: false; readonly error: string };

const ATTEMPTS = 2;

type Read = { readonly body: string } | { readonly error: string };

type Fitted =
  | { readonly body: string; readonly chosen: readonly IssueBlock[] }
  | { readonly over: number }
  | { readonly error: string };

function shortestOf(block: IssueBlock): IssueBlock {
  const last = block.shorter?.at(-1);
  return last === undefined ? block : { name: block.name, content: last };
}

function stepsOf(blocks: readonly IssueBlock[]): IssueBlock[][] {
  const steps: IssueBlock[][] = [[...blocks]];
  blocks.forEach((block, index) => {
    for (const content of block.shorter ?? []) {
      steps.push(
        blocks.map((other, at) => {
          if (at === index) {
            return { name: other.name, content };
          }
          return at < index ? shortestOf(other) : other;
        }),
      );
    }
  });
  return steps;
}

function fitBody(body: string, blocks: readonly IssueBlock[]): Fitted {
  let over = 0;
  for (const step of stepsOf(blocks)) {
    const next = spliceBlocks(body, step);
    if ("error" in next) {
      return next;
    }
    if (next.body.length <= ISSUE_BODY_LIMIT) {
      return { body: next.body, chosen: step };
    }
    over = next.body.length;
  }
  return { over };
}

function outsideOf(
  body: string,
  blocks: readonly IssueBlock[],
): { readonly size: number } | { readonly error: string } {
  const emptied = spliceBlocks(
    body,
    blocks.map((block) => ({ name: block.name, content: "" })),
  );
  return "error" in emptied ? emptied : { size: emptied.body.length };
}

function bodyOf(stdout: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || !("body" in parsed)) {
    return undefined;
  }
  const body: unknown = parsed.body;
  return typeof body === "string" ? body : undefined;
}

async function readBody(runner: Runner, target: BlockTarget): Promise<Read> {
  const done = await runner.run(
    "gh",
    [
      "issue",
      "view",
      String(target.issue),
      "--repo",
      target.repo,
      "--json",
      "body",
    ],
    { cwd: target.cwd },
  );
  if (done.code !== 0) {
    return {
      error: `gh issue view failed for issue #${target.issue}: ${done.stderr.trim()}. Check \`gh auth status\` and the issue number, then rerun.`,
    };
  }
  const body = bodyOf(done.stdout);
  if (body === undefined) {
    return {
      error: `gh returned unreadable output for issue #${target.issue}; rerun the write.`,
    };
  }
  return { body };
}

function refuseOver(
  target: BlockTarget,
  body: string,
  blocks: readonly IssueBlock[],
  over: number,
): WriteResult {
  const outside = outsideOf(body, blocks);
  if ("error" in outside) {
    return { ok: false, error: outside.error };
  }
  return {
    ok: false,
    error: `The body for issue #${target.issue} would be ${over} characters, over GitHub's ${ISSUE_BODY_LIMIT}-character limit even with its shortened blocks, so nothing was written. The text this command does not write takes ${outside.size} characters, and the blocks at their shortest take ${over - outside.size} characters. If the text it does not write is most of the limit, shorten that text; if the blocks are, answer or close decisions so fewer rows are listed, or complete or fix the incomplete briefs so their missing-field lines go away, then rerun.`,
  };
}

export async function writeIssueBlocks(
  runner: Runner,
  target: BlockTarget,
  blocks: readonly IssueBlock[],
): Promise<WriteResult> {
  if (blocks.length === 0) {
    return { ok: false, error: "No block was given, so nothing was written." };
  }
  let cause = "";
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    const before = await readBody(runner, target);
    if ("error" in before) {
      return { ok: false, error: before.error };
    }
    const fitted = fitBody(before.body, blocks);
    if ("error" in fitted) {
      return { ok: false, error: fitted.error };
    }
    if ("over" in fitted) {
      return refuseOver(target, before.body, blocks, fitted.over);
    }
    const { body, chosen } = fitted;
    const written = await runner.run(
      "gh",
      [
        "issue",
        "edit",
        String(target.issue),
        "--repo",
        target.repo,
        "--body-file",
        "-",
      ],
      { cwd: target.cwd, input: body },
    );
    if (written.code !== 0) {
      return {
        ok: false,
        error: `gh issue edit failed for issue #${target.issue}: ${written.stderr.trim()}. Check \`gh auth status\`, then rerun.`,
      };
    }
    const after = await readBody(runner, target);
    if ("error" in after) {
      return { ok: false, error: after.error };
    }
    const mismatch = blockMismatch(before.body, after.body, chosen);
    if (mismatch === undefined) {
      return { ok: true, body: after.body };
    }
    cause = mismatch;
  }
  return {
    ok: false,
    error: `Issue #${target.issue} did not keep the write: ${cause}, on ${ATTEMPTS} attempts. Another writer may be editing this body; re-read the issue, check who else is editing it, then rerun.`,
  };
}
