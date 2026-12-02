import type {
  EnvironmentRecord,
  ItemFacts,
  LadderRole,
  ProofStart,
  Reopen,
  Revert,
} from "../flow/index.js";
import {
  readDomainDocuments,
  type Capability,
  type Finding,
  type TreeDeps,
} from "../kb/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import type { CommandContext, Runner } from "../runtime/index.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import { ADR_FILE, decidedByAdrs } from "./ladder-adrs.js";
import { closesOf, reopensOf } from "./ladder-reads.js";
import { openLedger } from "./ledger-commands.js";

export interface LadderRead {
  capabilities: Capability[];
  problems: Finding[];
  items: Map<number, ItemFacts>;
  reverts: Revert[];
  reopens: Reopen[];
  closes: Map<number, Date>;
  adrs: Map<number, Date>;
  proofs: Map<string, EnvironmentRecord[]>;
  activations: Map<string, EnvironmentRecord[]>;
  skipped: number;
}

class LadderReadError extends Error {}

const ROLE_LABELS = new Map<string, LadderRole>([
  ["shape:decision", "decision"],
  ["shape:contract", "contract"],
  ["shape:impl", "implementation"],
]);

const DOCUMENTS =
  /^docs\/domains\/(context-map\.md|[^/]+\/(CHARTER|CAPABILITIES)\.md)$/;

const REVERTED = /This reverts commit ([0-9a-f]{40})\b/;

const unreadable = (what: string) =>
  new LadderReadError(
    `gh returned an unreadable answer for ${what}; rerun the command.`,
  );

const recordOf = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : undefined;

const textOf = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const dateOf = (value: unknown): Date | undefined => {
  const text = textOf(value);
  return text === undefined ? undefined : new Date(text);
};

async function treeOf(
  context: CommandContext,
  root: string,
): Promise<TreeDeps> {
  const { deps } = context;
  const listed = await deps.runner.run("git", ["ls-files", "-z"], {
    cwd: root,
  });
  if (listed.code !== 0) {
    throw new LadderReadError(
      `git ls-files failed: ${listed.stderr.trim()}. Run it inside the repository, then rerun.`,
    );
  }
  const files = listed.stdout.split("\0").filter((path) => path !== "");
  const texts = new Map<string, string>();
  for (const path of files.filter(
    (file) => DOCUMENTS.test(file) || ADR_FILE.test(file),
  )) {
    try {
      texts.set(path, await deps.fs.readFile(`${root}/${path}`));
    } catch (error) {
      if (!(
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      )) {
        throw error;
      }
    }
  }
  return { files: () => files, read: (path) => texts.get(path) ?? null };
}

async function repoOf(runner: Runner, root: string): Promise<string> {
  const view = await runner.run(
    "gh",
    ["repo", "view", "--json", "nameWithOwner"],
    {
      cwd: root,
    },
  );
  if (view.code !== 0) {
    throw new LadderReadError(
      `gh could not tell which repository this is: ${view.stderr.trim() || "no output"}. Check \`gh auth status\` and run it inside the repository, then rerun.`,
    );
  }
  const name = textOf(recordOf(parse(view.stdout))?.["nameWithOwner"]);
  if (name === undefined || name === "") {
    throw unreadable("the repository name");
  }
  return name;
}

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
): Promise<Record<string, unknown>> {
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
    throw unreadable(what);
  }
  return object;
}

function roleOf(labels: unknown): LadderRole | undefined {
  const names = Array.isArray(labels)
    ? labels.map((label: unknown) => textOf(recordOf(label)?.["name"]))
    : [];
  for (const [label, role] of ROLE_LABELS) {
    if (names.includes(label)) {
      return role;
    }
  }
  return undefined;
}

async function itemOf(
  runner: Runner,
  root: string,
  repo: string,
  number: number,
): Promise<ItemFacts> {
  const issue = await ghJson(
    runner,
    root,
    `repos/${repo}/issues/${number}`,
    `issue #${number}`,
  );
  const role = roleOf(issue["labels"]);
  if (issue["pull_request"] === undefined) {
    return {
      role,
      doneAt:
        issue["state"] === "closed" ? dateOf(issue["closed_at"]) : undefined,
    };
  }
  const pull = await ghJson(
    runner,
    root,
    `repos/${repo}/pulls/${number}`,
    `pull request #${number}`,
  );
  const mergeCommit = textOf(pull["merge_commit_sha"]);
  return {
    role,
    doneAt: dateOf(pull["merged_at"]),
    ...(mergeCommit === undefined ? {} : { mergeCommit }),
  };
}

async function itemsOf(
  runner: Runner,
  root: string,
  repo: string,
  numbers: readonly number[],
): Promise<Map<number, ItemFacts>> {
  const items = new Map<number, ItemFacts>();
  for (const number of numbers) {
    items.set(number, await itemOf(runner, root, repo, number));
  }
  return items;
}

async function revertsOf(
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

function addRecord(
  records: Map<string, EnvironmentRecord[]>,
  flag: string,
  record: EnvironmentRecord,
): void {
  records.set(flag, [...(records.get(flag) ?? []), record]);
}

function activationsOf(
  events: readonly LedgerEvent[],
): Map<string, EnvironmentRecord[]> {
  const records = new Map<string, EnvironmentRecord[]>();
  for (const event of events) {
    const label = event.label;
    const at = label?.indexOf("@") ?? -1;
    if (event.kind === "flag.activated" && label !== undefined && at > 0) {
      addRecord(records, label.slice(0, at), {
        environment: label.slice(at + 1),
        at: new Date(event.occurredAt),
      });
    }
  }
  return records;
}

function proofsOf(
  proofs: readonly ProofStart[],
): Map<string, EnvironmentRecord[]> {
  const records = new Map<string, EnvironmentRecord[]>();
  for (const proof of proofs) {
    addRecord(records, proof.flag, {
      environment: proof.environment,
      at: proof.at,
    });
  }
  return records;
}

export async function readLadder(
  context: CommandContext,
): Promise<LadderRead | { error: string }> {
  const opened = await openLedger(context);
  if ("error" in opened) {
    return { error: opened.error };
  }
  const proofs = await verificationProofs(context);
  if ("error" in proofs) {
    return { error: proofs.error };
  }
  const { deps } = context;
  const root = await deps.root();
  try {
    const tree = await treeOf(context, root);
    const documents = readDomainDocuments(tree);
    const adrs = await decidedByAdrs(documents, deps.fs, root, tree);
    const repo = await repoOf(deps.runner, root);
    const numbers = [
      ...new Set(documents.capabilities.flatMap((item) => item.items)),
    ].sort((a, b) => a - b);
    const items = await itemsOf(deps.runner, root, repo, numbers);
    const { events, skipped } = await opened.ledger.list({});
    const reverts = await revertsOf(
      deps.runner,
      root,
      repo,
      events.filter((event) => event.kind === "main.revert"),
    );
    const listed = new Set(numbers);
    return {
      capabilities: documents.capabilities,
      problems: documents.problems,
      items,
      reverts,
      reopens: reopensOf(events, listed),
      closes: closesOf(events, listed),
      adrs,
      proofs: proofsOf(proofs),
      activations: activationsOf(events),
      skipped,
    };
  } catch (error) {
    if (error instanceof LadderReadError) {
      return { error: error.message };
    }
    throw error;
  }
}
