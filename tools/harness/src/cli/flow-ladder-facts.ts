import type {
  EnvironmentRecord,
  ItemFacts,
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
import type { CommandContext } from "../runtime/index.js";
import { verificationProofs } from "./flow-constraint-proofs.js";
import {
  LadderReadError,
  readItems,
  readReverts,
  repoOf,
} from "./flow-ladder-github.js";
import { ADR_FILE, decidedByAdrs } from "./ladder-adrs.js";
import { activationsOf, closesOf, reopensOf } from "./ladder-reads.js";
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

const DOCUMENTS =
  /^docs\/domains\/(context-map\.md|[^/]+\/(CHARTER|CAPABILITIES)\.md)$/;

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

function proofsOf(
  proofs: readonly ProofStart[],
): Map<string, EnvironmentRecord[]> {
  const records = new Map<string, EnvironmentRecord[]>();
  for (const proof of proofs) {
    records.set(proof.flag, [
      ...(records.get(proof.flag) ?? []),
      { environment: proof.environment, at: proof.at },
    ]);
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
    const items = await readItems(deps.runner, repo, numbers);
    const { events, skipped } = await opened.ledger.list({});
    const reverts = await readReverts(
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
