import {
  FLAG_MANIFEST,
  FlagError,
  findProof,
  parseManifest,
  VPS_ENVIRONMENT,
} from "../flag/index.js";
import { IdeaRepository } from "../idea/index.js";
import type { TreeDeps } from "../kb/index.js";
import type { Ledger } from "../ledger/index.js";
import {
  CommandError,
  type Clock,
  type FileSystem,
  type Runner,
} from "../runtime/index.js";
import type { EvidenceSource, IssueRecord } from "./gather.js";

const ISSUE_FIELDS = "state,stateReason,labels,closedByPullRequestsReferences";

export interface SourceInput {
  runner: Runner;
  fs: FileSystem;
  clock: Clock;
  root: string;
  tree: TreeDeps;
  ledger: Pick<Ledger, "list">;
}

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

async function ghJson(
  runner: Runner,
  root: string,
  args: string[],
  what: string,
): Promise<Record<string, unknown>> {
  const found = await runner.run("gh", args, { cwd: root });
  if (found.code !== 0) {
    const reason = found.stderr.trim() || `exit code ${found.code}`;
    throw new CommandError(
      `${what} failed: ${reason}. Set GH_TOKEN to the workflow token in CI, or run gh auth login, then rerun.`,
    );
  }
  try {
    return record(JSON.parse(found.stdout));
  } catch {
    throw new CommandError(
      `${what} did not print JSON. Run gh ${args.join(" ")} by hand to see what it prints, and check gh --version for a release that changed its output; then rerun.`,
    );
  }
}

function issueOf(value: Record<string, unknown>): IssueRecord {
  const labels = Array.isArray(value["labels"]) ? value["labels"] : [];
  const pulls = Array.isArray(value["closedByPullRequestsReferences"])
    ? value["closedByPullRequestsReferences"]
    : [];
  return {
    closed: value["state"] === "CLOSED",
    completed: value["stateReason"] === "COMPLETED",
    labels: labels.flatMap((label) => {
      const name = textOf(record(label)["name"]);
      return name === undefined ? [] : [name];
    }),
    pullRequests: pulls.flatMap((pull) => {
      const number = numberOf(record(pull)["number"]);
      return number === undefined ? [] : [number];
    }),
  };
}

export function evidenceSource(input: SourceInput): EvidenceSource {
  const { runner, root, tree, ledger, fs, clock } = input;
  return {
    async issue(number) {
      const value = await ghJson(
        runner,
        root,
        ["issue", "view", String(number), "--json", ISSUE_FIELDS],
        `gh issue view ${number}`,
      );
      return issueOf(value);
    },
    async pullRequestMerged(number) {
      const value = await ghJson(
        runner,
        root,
        ["pr", "view", String(number), "--json", "mergedAt"],
        `gh pr view ${number}`,
      );
      return textOf(value["mergedAt"]) !== undefined;
    },
    async declaredFlags() {
      const text = tree.read(FLAG_MANIFEST);
      if (text === null) {
        throw new CommandError(
          `${FLAG_MANIFEST} is missing, so the flags in code cannot be read. Restore the flag manifest, then rerun.`,
        );
      }
      try {
        return new Set(parseManifest(text).map((entry) => entry.name));
      } catch (error) {
        if (!(error instanceof FlagError)) {
          throw error;
        }
        throw new CommandError(error.message);
      }
    },
    async activations() {
      const found = await ledger.list({ kind: "flag.activated" });
      return new Set(
        found.events.flatMap((event) =>
          event.label === undefined ? [] : [event.label],
        ),
      );
    },
    async liveRun(flag) {
      const repo = new IdeaRepository(fs, clock, root);
      const proof = await findProof(repo, flag, VPS_ENVIRONMENT);
      return proof?.source === "live-run";
    },
  };
}
