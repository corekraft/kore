import type { ItemFacts, LadderRole, Revert } from "../flow/index.js";
import {
  repositoryGraphql,
  type GraphqlRaw,
  type LedgerEvent,
} from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";

export class LadderReadError extends Error {}

const ITEM_BATCH = 50;
const LABELS = 100;
const REVERTED = /This reverts commit ([0-9a-f]{40})\b/;

const ROLE_LABELS = new Map<string, LadderRole>([
  ["shape:decision", "decision"],
  ["shape:contract", "contract"],
  ["shape:impl", "implementation"],
]);

const recordOf = (value: unknown): GraphqlRaw | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : undefined;

const textOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const dateOf = (value: unknown): Date | undefined => {
  const text = textOf(value);
  return text === undefined ? undefined : new Date(text);
};

function parse(text: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return undefined;
  }
}

async function ghJson(
  runner: Runner,
  root: string,
  endpoint: string,
  what: string,
): Promise<GraphqlRaw> {
  const done = await runner.run("gh", ["api", "--method", "GET", endpoint], {
    cwd: root,
  });
  if (done.code !== 0) {
    throw new LadderReadError(
      `gh could not read ${what}: ${done.stderr.trim() || "no output"}. Check \`gh auth status\`, then rerun.`,
    );
  }
  const object = recordOf(parse(done.stdout));
  if (object === undefined) {
    throw new LadderReadError(
      `gh returned an unreadable answer for ${what}; rerun the command.`,
    );
  }
  return object;
}

export async function repoOf(runner: Runner, root: string): Promise<string> {
  const view = await runner.run(
    "gh",
    ["repo", "view", "--json", "nameWithOwner"],
    { cwd: root },
  );
  if (view.code !== 0) {
    throw new LadderReadError(
      `gh could not tell which repository this is: ${view.stderr.trim() || "no output"}. Check \`gh auth status\` and run it inside the repository, then rerun.`,
    );
  }
  const name = textOf(recordOf(parse(view.stdout))?.["nameWithOwner"]);
  if (name === undefined || name === "") {
    throw new LadderReadError(
      "gh returned an unreadable answer for the repository name; rerun the command.",
    );
  }
  return name;
}

function roleOf(labels: unknown[]): LadderRole | undefined {
  const names = labels.map((label) => textOf(recordOf(label)?.["name"]));
  for (const [label, role] of ROLE_LABELS) {
    if (names.includes(label)) {
      return role;
    }
  }
  return undefined;
}

function itemOf(value: unknown, number: number, repo: string): ItemFacts {
  const fields = recordOf(value);
  if (fields === undefined) {
    throw new LadderReadError(
      `Issue #${number} was not found in ${repo}. Check the number and the repository, then rerun.`,
    );
  }
  const connection = recordOf(fields["labels"]);
  const nodes = connection?.["nodes"];
  const total = connection?.["totalCount"];
  if (typeof total === "number" && total > LABELS) {
    throw new LadderReadError(
      `#${number} has ${total} labels, more than the ${LABELS} the harness reads, so its shape label cannot be read: cut #${number} to ${LABELS} labels or fewer, then rerun the command.`,
    );
  }
  if (
    !Array.isArray(nodes) ||
    typeof total !== "number" ||
    total > nodes.length
  ) {
    throw new LadderReadError(
      `gh returned labels for #${number} that the harness cannot read; rerun the command, and if it repeats, check gh auth status.`,
    );
  }
  const role = roleOf(nodes);
  if (fields["__typename"] === "PullRequest") {
    const mergeCommit = textOf(recordOf(fields["mergeCommit"])?.["oid"]);
    return {
      role,
      doneAt: dateOf(fields["mergedAt"]),
      ...(mergeCommit === undefined ? {} : { mergeCommit }),
    };
  }
  return {
    role,
    doneAt:
      fields["state"] === "CLOSED" ? dateOf(fields["closedAt"]) : undefined,
  };
}

function selectionOf(batch: readonly number[]): string {
  return batch
    .map(
      (number, k) =>
        `i${k}: issueOrPullRequest(number: ${number}) { __typename ... on Issue { state closedAt labels(first: ${LABELS}) { totalCount nodes { name } } } ... on PullRequest { state mergedAt mergeCommit { oid } labels(first: ${LABELS}) { totalCount nodes { name } } } }`,
    )
    .join("\n    ");
}

export async function readItems(
  runner: Runner,
  repo: string,
  numbers: readonly number[],
): Promise<Map<number, ItemFacts>> {
  const items = new Map<number, ItemFacts>();
  for (let start = 0; start < numbers.length; start += ITEM_BATCH) {
    const batch = numbers.slice(start, start + ITEM_BATCH);
    const [first = 0] = batch;
    const read = await repositoryGraphql(
      runner,
      `the listed items starting at #${first}`,
      repo,
      selectionOf(batch),
    );
    if (typeof read === "string") {
      throw new LadderReadError(read);
    }
    for (const [k, number] of batch.entries()) {
      items.set(number, itemOf(read[`i${k}`], number, repo));
    }
  }
  return items;
}

export async function readReverts(
  runner: Runner,
  root: string,
  repo: string,
  events: readonly LedgerEvent[],
): Promise<Revert[]> {
  const reverts: Revert[] = [];
  for (const event of events) {
    const sha = event.id.slice(event.id.lastIndexOf(":") + 1);
    const commit = await ghJson(
      runner,
      root,
      `repos/${repo}/commits/${sha}`,
      `commit ${sha}`,
    );
    const message = textOf(recordOf(commit["commit"])?.["message"]);
    const reverted =
      message === undefined ? undefined : REVERTED.exec(message)?.[1];
    if (reverted !== undefined) {
      reverts.push({ reverted, at: new Date(event.occurredAt) });
    }
  }
  return reverts;
}
