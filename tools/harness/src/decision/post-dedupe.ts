import { formatSender, type Sender } from "../sender/index.js";
import { DecisionError } from "./decision.js";

export interface OpenBrief {
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly body: string;
}

export interface DedupePorts {
  readonly supersessionRecorded: (
    number: number,
    supersedes: number,
  ) => Promise<boolean>;
  readonly openBriefs: () => Promise<
    { issues: readonly OpenBrief[] } | { error: string }
  >;
  readonly closeBrief: (
    number: number,
    comment: string,
  ) => Promise<{ ok: true } | { ok: false; message: string }>;
  readonly dependentsOf: (
    issue: number,
  ) => Promise<{ dependents: readonly string[] } | { error: string }>;
  readonly addBlocker: (
    dependent: string,
    blocker: number,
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
  const [first, ...rest] = others.toSorted((a, b) => a.number - b.number);
  if (first === undefined) {
    return;
  }
  const named = others.map((issue) => `#${issue.number}`).join(", ");
  const newest = rest.at(-1);
  const remedy =
    newest === undefined
      ? `To replace it, rerun with --supersedes ${first.number}, which closes it.`
      : `First reduce them to one: rerun the brief already filed as #${newest.number} with --supersedes ${first.number}, with its text on stdin (the issue body without its first two lines, the sender line and the writer marker), which files nothing and closes #${first.number}. Repeat until one is open, then rerun this command with --supersedes naming it.`;
  throw new DecisionError(
    `Ticket #${parent} already has an open brief, ${named}, so nothing is filed. If an open brief asks a different question, do not supersede it: wait until it is answered or closed, then rerun this command. If it asks the same question: ${remedy}`,
  );
}

async function moveDependents(
  ports: Pick<DedupePorts, "dependentsOf" | "addBlocker">,
  filed: { number: number; url: string },
  supersedes: number,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const earlier = await ports.dependentsOf(supersedes);
  if ("error" in earlier) {
    return { ok: false, message: earlier.error };
  }
  const later = await ports.dependentsOf(filed.number);
  if ("error" in later) {
    return { ok: false, message: later.error };
  }
  const held = new Set([...later.dependents, filed.url]);
  for (const dependent of earlier.dependents) {
    if (!held.has(dependent)) {
      const added = await ports.addBlocker(dependent, filed.number);
      if (!added.ok) {
        return added;
      }
    }
  }
  return { ok: true };
}

export async function closeSuperseded(
  ports: Pick<DedupePorts, "closeBrief" | "dependentsOf" | "addBlocker">,
  sender: Sender,
  filed: { number: number; url: string },
  supersedes: number,
): Promise<void> {
  const moved = await moveDependents(ports, filed, supersedes);
  const closed = moved.ok
    ? await ports.closeBrief(
        supersedes,
        `${formatSender(sender)}\nSuperseded by #${filed.number}: ${filed.url}`,
      )
    : moved;
  if (!closed.ok) {
    throw new DecisionError(
      `The brief was filed at ${filed.url}, but #${supersedes} was not closed: ${closed.message} Rerun the same command with --supersedes ${supersedes} and the same brief: it files nothing again, makes the new brief block what #${supersedes} blocks, and closes #${supersedes}.`,
    );
  }
}
