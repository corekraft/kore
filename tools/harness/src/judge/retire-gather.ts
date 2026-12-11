import { activationProof, LOCAL_ENVIRONMENT } from "../flag/index.js";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import type { ChangedFile } from "./diff.js";
import type { Api } from "./manifest-source.js";
import { parseExpandPr } from "./parse-expand-pr.js";
import {
  markedFlagsOf,
  outcomeOf,
  overlayOffFlagsOf,
  retiredFlagsOf,
  retirementMismatch,
  retirementRefusals,
  RULE_FLAG,
  type RetirementFacts,
  type RetirementMode,
  unrelatedDropsOf,
  unrelatedMismatch,
  unrelatedOverlayDropsOf,
} from "./retire-precheck.js";
import {
  readBaseRules,
  readHeadRecords,
  type BaseRules,
} from "./retire-reads.js";

export type RetirementVerdict =
  { accepted: true } | { accepted: false; mismatch: string };

export interface RetireRead {
  context: CommandContext;
  root: string;
  repo: string;
  api: Api;
  view: { baseSha: string; headSha: string };
  files: readonly ChangedFile[];
  declaration: { pattern: string; expandStep: number | undefined };
}

interface Shared {
  expandStep: number | undefined;
  rules: BaseRules;
  labels: ReadonlySet<string>;
  head: Map<string, string>[];
  merged: boolean;
}

async function activatedLabels(read: RetireRead): Promise<ReadonlySet<string>> {
  const { deps } = read.context;
  const main = (await bundleMainRoot(deps)) ?? read.root;
  const ledger = new Ledger(
    deps.fs,
    deps.clock,
    deps.ids,
    `${main}/${DEFAULT_LEDGER}`,
  );
  const { events } = await ledger.list({ kind: "flag.activated" });
  return new Set(events.map((event) => event.label ?? ""));
}

async function expandMerged(read: RetireRead): Promise<boolean> {
  const step = read.declaration.expandStep;
  if (step === undefined) {
    return false;
  }
  const view = await read.api([
    "pr",
    "view",
    String(step),
    "--json",
    "mergedAt",
    "--repo",
    read.repo,
  ]);
  return parseExpandPr(view)?.mergedAt !== undefined;
}

function factsOf(
  flag: string,
  mode: RetirementMode,
  shared: Shared,
  proven: boolean,
  refused: readonly string[],
  overlayAtHead: boolean,
): RetirementFacts {
  return {
    flag,
    mode,
    overlayAtHead,
    ruleOn: shared.rules.features[RULE_FLAG] === true,
    onAtBase: shared.rules.features[flag] === true,
    entry: shared.rules.entries.find((entry) => entry.name === flag),
    activated: shared.labels.has(`${flag}@${LOCAL_ENVIRONMENT}`),
    outcome: outcomeOf(flag, proven, shared.head),
    proofRefused: refused,
    expandStep: shared.expandStep,
    expandMerged: shared.merged,
  };
}

export async function retirementOf(
  read: RetireRead,
): Promise<RetirementVerdict | undefined> {
  const flags: { flag: string; mode: RetirementMode }[] =
    read.declaration.pattern === "expand-contract"
      ? [
          ...retiredFlagsOf(read.files).map((flag) => ({
            flag,
            mode: "removed" as const,
          })),
          ...markedFlagsOf(read.files).map((flag) => ({
            flag,
            mode: "marked" as const,
          })),
        ]
      : [];
  if (flags.length === 0) {
    return undefined;
  }
  const retiredNames = flags.map(({ flag }) => flag);
  const removedNames = flags
    .filter(({ mode }) => mode === "removed")
    .map(({ flag }) => flag);
  const overlayOff = overlayOffFlagsOf(read.files, retiredNames);
  const unrelated = unrelatedDropsOf(read.files, retiredNames);
  if (unrelated.length > 0) {
    return { accepted: false, mismatch: unrelatedMismatch(unrelated) };
  }
  const { api, repo, view } = read;

  const head = await readHeadRecords(api, repo, view.headSha);
  const shared: Shared = {
    expandStep: read.declaration.expandStep,
    rules: await readBaseRules(api, repo, view.baseSha),
    labels: await activatedLabels(read),
    head: head.fields,
    merged: await expandMerged(read),
  };
  const overlayDrops = unrelatedOverlayDropsOf(
    read.files,
    removedNames,
    shared.rules.entries.map((entry) => entry.name),
  );
  if (overlayDrops.length > 0) {
    return { accepted: false, mismatch: unrelatedMismatch(overlayDrops) };
  }
  const refused: { flag: string; reasons: string[] }[] = [];
  for (const { flag, mode } of flags) {
    const overlayAtHead = !overlayOff.includes(flag);
    const proof = await activationProof(
      head.records,
      flag,
      LOCAL_ENVIRONMENT,
      undefined,
    );
    const reasons = retirementRefusals(
      factsOf(
        flag,
        mode,
        shared,
        proof.proof !== undefined,
        proof.refused,
        overlayAtHead,
      ),
    );
    if (reasons.length > 0) {
      refused.push({ flag, reasons });
    }
  }
  return refused.length === 0
    ? { accepted: true }
    : { accepted: false, mismatch: retirementMismatch(refused) };
}

export function withRetirement<
  T extends { patternMatches: boolean; patternMismatch?: string },
>(verdict: T, retirement: RetirementVerdict | undefined): T {
  if (retirement?.accepted !== false) {
    return verdict;
  }
  const { patternMismatch } = verdict;
  return {
    ...verdict,
    patternMatches: false,
    patternMismatch:
      patternMismatch === undefined
        ? retirement.mismatch
        : `${patternMismatch}; ${retirement.mismatch}`,
  };
}
