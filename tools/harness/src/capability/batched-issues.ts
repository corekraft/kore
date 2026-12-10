import { CommandError, type Runner } from "../runtime/index.js";

const record = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const textOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const numberOf = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isSafeInteger(value) ? value : undefined;

const ITEM_FIELDS =
  "state stateReason labels(first: 100) { nodes { name } } closedByPullRequestsReferences(first: 100, includeClosedPrs: true) { nodes { number mergedAt } }";

const ITEMS_WHAT = "gh api graphql for the capability items";

const ITEMS_FIX =
  "Set GH_TOKEN to the workflow token in CI, or run gh auth login, then rerun.";

const RATE_LIMITED = /rate limit|HTTP (403|429)\b/i;

export interface BatchedIssue {
  closed: boolean;
  completed: boolean;
  labels: readonly string[];
  pullRequests: readonly { number: number; merged: boolean }[];
}

function itemsQuery(numbers: readonly number[]): string {
  const selections = numbers.map(
    (number, index) =>
      `item${index}: issue(number: ${number}) { ${ITEM_FIELDS} }`,
  );
  return `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${selections.join(" ")} } }`;
}

function parsedOf(text: string): Record<string, unknown> | undefined {
  try {
    return record(JSON.parse(text));
  } catch {
    return undefined;
  }
}

function errorsOf(
  body: Record<string, unknown> | undefined,
): Record<string, unknown>[] {
  const errors = body?.["errors"];
  return Array.isArray(errors) ? errors.map(record) : [];
}

function messagesOf(errors: readonly Record<string, unknown>[]): string {
  return errors
    .map((error) => textOf(error["message"]) ?? "an unnamed error")
    .join("; ");
}

function nodesOf(connection: unknown): unknown[] {
  const nodes = record(connection)["nodes"];
  return Array.isArray(nodes) ? nodes : [];
}

function batchedIssueOf(value: Record<string, unknown>): BatchedIssue {
  return {
    closed: value["state"] === "CLOSED",
    completed: value["stateReason"] === "COMPLETED",
    labels: nodesOf(value["labels"]).flatMap((label) => {
      const name = textOf(record(label)["name"]);
      return name === undefined ? [] : [name];
    }),
    pullRequests: nodesOf(value["closedByPullRequestsReferences"]).flatMap(
      (pull) => {
        const number = numberOf(record(pull)["number"]);
        return number === undefined
          ? []
          : [
              {
                number,
                merged: textOf(record(pull)["mergedAt"]) !== undefined,
              },
            ];
      },
    ),
  };
}

export async function batchedIssues(
  runner: Runner,
  root: string,
  numbers: readonly number[],
): Promise<ReadonlyMap<number, BatchedIssue>> {
  if (numbers.length === 0) {
    return new Map();
  }
  const found = await runner.run(
    "gh",
    [
      "api",
      "graphql",
      "-F",
      "owner={owner}",
      "-F",
      "name={repo}",
      "-f",
      `query=${itemsQuery(numbers)}`,
    ],
    { cwd: root },
  );
  const body = parsedOf(found.stdout);
  const errors = errorsOf(body);
  if (errors.some((error) => textOf(error["type"]) === "NOT_FOUND")) {
    throw new CommandError(
      `${ITEMS_WHAT} could not read every item: ${messagesOf(errors)} Check that each capability item is an issue of this repository, then rerun.`,
    );
  }
  if (
    errors.length > 0 ||
    (found.code !== 0 && RATE_LIMITED.test(found.stderr))
  ) {
    const reason = (
      errors.length > 0 ? messagesOf(errors) : found.stderr.trim()
    ).replace(/\.+$/, "");
    throw new CommandError(
      `${ITEMS_WHAT} was refused: ${reason}. A rate limit or query limit clears on its own, so wait and rerun. For any other message, check gh auth status, then rerun.`,
    );
  }
  if (found.code !== 0) {
    const reason = found.stderr.trim() || `exit code ${found.code}`;
    throw new CommandError(`${ITEMS_WHAT} failed: ${reason}. ${ITEMS_FIX}`);
  }
  if (body === undefined) {
    throw new CommandError(
      `${ITEMS_WHAT} did not print JSON. Check gh --version for a release that changed its output, check gh auth status, then rerun.`,
    );
  }
  const repository = record(record(body["data"])["repository"]);
  const issues = new Map<number, BatchedIssue>();
  numbers.forEach((number, index) => {
    const item = repository[`item${index}`];
    if (typeof item !== "object" || item === null) {
      throw new CommandError(
        `${ITEMS_WHAT} could not read the item for issue ${number}: GitHub returned no answer for it. Check that issue ${number} is an issue of this repository, then rerun.`,
      );
    }
    issues.set(number, batchedIssueOf(record(item)));
  });
  return issues;
}
