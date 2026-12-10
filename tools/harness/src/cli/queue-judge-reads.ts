import type { CommandContext } from "../runtime/index.js";
import { JudgeError } from "../judge/index.js";
import { QueueError } from "./queue-error.js";
import { gh } from "./queue-gh.js";

interface EvidenceScope {
  readonly context: CommandContext;
  readonly repo: string;
  readonly root: string;
}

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
  { context, repo, root }: EvidenceScope,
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
