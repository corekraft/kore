import {
  fullRunListArgs,
  fullWorkflowPresent,
  JudgeError,
  type FullRunRow,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { QueueError } from "./queue-error.js";
import { gh } from "./queue-gh.js";

const EVIDENCE_CONTEXT = "kore/evidence";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const recordOf = (value: unknown): Record<string, unknown> =>
  isRecord(value) ? value : {};

function parsedStatus(text: string, head: string): unknown {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed;
  } catch {
    throw new QueueError(
      `gh returned unreadable commit status for ${head.slice(0, 7)}; rerun the command.`,
    );
  }
}

export async function evidenceAt(
  {
    context,
    repo,
    root,
  }: { context: CommandContext; repo: string; root: string },
  head: string,
): Promise<string | undefined> {
  const text = await gh(
    context,
    ["api", `repos/${repo}/commits/${head}/status`],
    root,
  );
  const statuses = parsedStatus(text, head);
  const list = recordOf(statuses)["statuses"];
  const evidence = (Array.isArray(list) ? list : [])
    .map(recordOf)
    .find((status) => status["context"] === EVIDENCE_CONTEXT);
  return evidence?.["state"] === "success" ? head : undefined;
}

export async function judgeRead<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof JudgeError) {
      throw new QueueError(error.message);
    }
    throw error;
  }
}

function runRowsOf(text: string): FullRunRow[] {
  let rows: unknown;
  try {
    rows = JSON.parse(text);
  } catch {
    rows = undefined;
  }
  if (!Array.isArray(rows)) {
    throw new QueueError(
      "gh returned an unreadable run list; rerun the command.",
    );
  }
  return rows.filter(isRecord);
}

export async function fullRunsOf(
  context: CommandContext,
  repo: string,
  root: string,
  app: boolean,
): Promise<FullRunRow[]> {
  if (app && !(await fullWorkflowPresent(context.deps.runner, root, repo))) {
    return [];
  }
  return runRowsOf(await gh(context, fullRunListArgs(repo), root));
}
