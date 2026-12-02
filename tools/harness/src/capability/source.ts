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
