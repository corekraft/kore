// The reads behind `flow ladder`: the capability documents through the kb reader, each listed item's facts from GitHub (its role from its shape label, when it was done, a pull request's merge commit), the reverts on main, and each flag's proofs and activations. Read-only: only GET calls reach GitHub. A failed read comes back as an error that names the fix.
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

/** What the ladder reads: the capabilities and the kb problems, each listed item's facts, the reverts on main, the reopens of listed issues and the first close the ledger recorded for each, the proofs and activations by flag, and the ledger lines left out. */
export interface LadderRead {
  capabilities: Capability[];
  problems: Finding[];
  items: Map<number, ItemFacts>;
  reverts: Revert[];
  reopens: Reopen[];
  closes: Map<number, Date>;
  /** The accept date of each accepted ADR the capabilities list in decided-by, by number (ADR 0193). */
  adrs: Map<number, Date>;
  proofs: Map<string, EnvironmentRecord[]>;
  activations: Map<string, EnvironmentRecord[]>;
  skipped: number;
}

/** A read the ladder cannot use; its message says what to fix. Caught in readLadder and returned as an error. */
class LadderReadError extends Error {}

/** The shape label that gives an item its role (ADR 0192). */
const ROLE_LABELS = new Map<string, LadderRole>([
  ["shape:decision", "decision"],
  ["shape:contract", "contract"],
  ["shape:impl", "implementation"],
]);

/** The files the kb reader reads: the context map, and each domain's charter and capability list. */
const DOCUMENTS =
  /^docs\/domains\/(context-map\.md|[^/]+\/(CHARTER|CAPABILITIES)\.md)$/;

/** The commit a revert names, as git revert writes it in the message. */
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

/** The tracked files, and the text of the documents among them; a file git lists but the disk lacks reads as absent. */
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

/** The repository gh names for this checkout; a failed call keeps gh's own reason, such as a missing login, beside the fix. */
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

/** One gh call that answers with a JSON object; a failed call or any other answer is a read error. */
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

/** The role an item plays, from the shape label it carries; none when it carries none of the three. */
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

/** One listed item's facts: an issue is done when it is closed; a pull request, when it is merged. */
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

/** The facts of every listed item, by number. */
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

/** Each revert on main that names the commit it reverts, read from its message, with when it landed. A revert whose message names none is left out. */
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

/** Adds one record under its flag. */
function addRecord(
  records: Map<string, EnvironmentRecord[]>,
  flag: string,
  record: EnvironmentRecord,
): void {
  records.set(flag, [...(records.get(flag) ?? []), record]);
}

/** The flag.activated records, by flag: each label names its flag and environment as `flag@environment`. */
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

/** The proofs that activation would count, by flag. */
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

/** Everything the ladder reads, or the error that says what to fix. The ledger and the proofs are read before GitHub. */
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
      problems: [...documents.problems, ...adrs.problems],
      items,
      reverts,
      reopens: reopensOf(events, listed),
      closes: closesOf(events, listed),
      adrs: adrs.adrs,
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
