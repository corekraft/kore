import { formatSender, type Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";

export interface OpenBrief {
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly body: string;
}

export interface DedupePorts {
  readonly openBriefs: () => Promise<
    { issues: readonly OpenBrief[] } | { error: string }
  >;
  readonly closeBrief: (
    number: number,
    comment: string,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
}

const UNBLOCKS = /^### Unblocks[ \t]*$([\s\S]*?)(?=^### |(?![\s\S]))/m;

export function parentOf(body: string): number | undefined {
  const section = UNBLOCKS.exec(body.replace(/\r\n/g, "\n"))?.[1];
  const named = /(?:^|[^\w])#([1-9]\d*)\b/.exec(section ?? "")?.[1];
  return named === undefined ? undefined : Number(named);
}

export async function refuseDuplicate(
  ports: Pick<DedupePorts, "openBriefs">,
  parent: number | undefined,
  supersedes: number | undefined,
): Promise<void> {
  if (parent === undefined) {
    return;
  }
  const listed = await ports.openBriefs();
  if ("error" in listed) {
    throw new DecisionError(listed.error);
  }
  const others = listed.issues.filter(
    (issue) => issue.number !== supersedes && parentOf(issue.body) === parent,
  );
  const [first] = others;
  if (first === undefined) {
    return;
  }
  const named = others.map((issue) => `#${issue.number}`).join(", ");
  throw new DecisionError(
    `Ticket #${parent} already has an open brief, ${named}, so nothing is filed. To replace it, rerun with --supersedes ${first.number}, which closes it; if several are open, replace or close each with --supersedes.`,
  );
}

export async function closeSuperseded(
  ports: Pick<DedupePorts, "closeBrief">,
  sender: Sender,
  filed: { number: number; url: string },
  supersedes: number,
): Promise<void> {
  const closed = await ports.closeBrief(
    supersedes,
    `${formatSender(sender)}\nSuperseded by #${filed.number}: ${filed.url}`,
  );
  if (!closed.ok) {
    throw new DecisionError(
      `The brief was filed at ${filed.url}, but #${supersedes} was not closed: ${closed.message} Rerun the same command with --supersedes ${supersedes} and the same brief: it files nothing again and closes #${supersedes}.`,
    );
  }
}
