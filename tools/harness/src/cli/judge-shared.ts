import { join, resolve } from "node:path";
import { HARNESS_CONFIG, parseHarnessConfig } from "../flow/index.js";
import { DEFAULT_LEDGER, Ledger, LedgerPin } from "../ledger/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { recordEvidence, withEvidence } from "./judge-evidence.js";
import { guardSelfChange } from "./judge-self-change.js";
import {
  APP_FLAG_RULE,
  JudgeError,
  UPSTREAM_RULE,
  applyChecklist,
  charterGuardOn,
  guardCharter,
  precheck,
  reviewersFor,
  type Report,
} from "../judge/index.js";
export { checklistModes } from "./judge-modes.js";
import {
  checklistModes,
  precheckModes,
  precheckReaders,
} from "./judge-modes.js";

export const FAILED = 1;

export function prNumber(operand: string | undefined, usage: string): number {
  if (operand === undefined || !/^\d+$/.test(operand) || Number(operand) < 1) {
    throw new JudgeError(`Missing or invalid PR number. ${usage}`);
  }
  return Number(operand);
}

const commandLedgerPins = new WeakMap<CommandContext, LedgerPin>();

export async function openJudgeLedger(
  context: CommandContext,
): Promise<Ledger> {
  const { deps } = context;
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    throw new JudgeError(
      "Cannot find the main checkout from the harness bundle's location, so there is no ledger to record to. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  const path = resolve(main, DEFAULT_LEDGER);
  const pin =
    commandLedgerPins.get(context) ?? new LedgerPin(deps.fs, deps.clock, path);
  commandLedgerPins.set(context, pin);
  return new Ledger(deps.fs, deps.clock, deps.ids, path, { pin });
}

async function activatedBy(
  context: CommandContext,
  report: Report,
): Promise<ReadonlySet<string>> {
  if (report.guardrailChanges === undefined) {
    return new Set();
  }
  const ledger = await openJudgeLedger(context);
  const { events } = await ledger.list({ kind: "guardrail.activated" });
  return new Set(
    events.flatMap((e) => (e.label === undefined ? [] : [e.label])),
  );
}

async function charterOwnerOf(
  context: CommandContext,
  repo: string,
): Promise<string | undefined> {
  const { deps } = context;
  const main = await bundleMainRoot(deps);
  if (main === undefined || !(await charterGuardOn(deps.fs, main))) {
    return undefined;
  }
  const config = await harnessConfigOf(
    context,
    main,
    "The charter guard reads the owner from this file; fix it, then rerun.",
  );
  return config?.ownerLogin ?? ownerOf(repo);
}

export async function harnessConfigOf(
  { deps }: CommandContext,
  main: string,
  fix: string,
) {
  const file = join(main, HARNESS_CONFIG);
  const config = (await deps.fs.exists(file))
    ? parseHarnessConfig(await deps.fs.readFile(file), HARNESS_CONFIG)
    : undefined;
  if (config !== undefined && "error" in config) {
    throw new JudgeError(`${config.error} ${fix}`);
  }
  return config;
}

type CheckedArgs = [
  context: CommandContext,
  root: string,
  repo: string,
  pr: number,
  reviewers: readonly string[],
  app?: boolean,
];

export async function checkedPrecheck(...args: CheckedArgs): Promise<Report> {
  const [context, root, repo, pr, reviewers, app = false] = args;
  const modes = await checklistModes(context);
  if (app) {
    const read = await precheck(context, root, repo, pr, reviewers, {
      app: true,
    });
    return applyChecklist(read, modes, await activatedBy(context, read));
  }
  const owner = await charterOwnerOf(context, repo);
  const read = await precheck(context, root, repo, pr, reviewers, {
    ...(await precheckModes(context)),
    ...precheckReaders(context),
  });
  const report = await withEvidence(
    context,
    root,
    repo,
    owner === undefined
      ? read
      : await guardCharter(context, { root, repo, owner }, read),
  );
  return guardSelfChange(
    context,
    { root, repo, reviewers },
    applyChecklist(report, modes, await activatedBy(context, report)),
  );
}

async function recordAudits(
  context: CommandContext,
  ledger: Ledger,
  report: Report,
): Promise<void> {
  const failing = new Set([
    ...(report.audited ?? [])
      .map(({ rule }) => rule)
      .filter((rule) => !TRACKED.includes(rule)),
    ...(report.audits ?? [])
      .map(({ item }) => item.split("/")[0] ?? item)
      .filter((rule) => [UPSTREAM_RULE, APP_FLAG_RULE].includes(rule)),
  ]);
  if (failing.size === 0 || report.head === undefined) {
    return;
  }
  const logged = new Set(
    (await ledger.list({ kind: "guard.audit" })).events.map((e) => e.id),
  );
  const idea = report.idea;
  const upstream = report.audits?.find(({ item }) => item === UPSTREAM_RULE);
  for (const rule of failing) {
    const id = `judge.audit:${report.pr}:${report.head}:${rule}`;
    if (logged.has(id)) {
      continue;
    }
    const event = await ledger.record({
      source: "github",
      kind: "guard.audit",
      occurredAt: context.deps.clock.now().toISOString(),
      label: rule,
      id,
      ...(idea !== undefined && /^[\w.:/#@-]{1,128}$/.test(idea)
        ? { idea }
        : {}),
      ...(rule === UPSTREAM_RULE
        ? { gate: upstream?.gate, flags: upstream?.flags }
        : {}),
    });
    if (!event.ok) {
      throw new JudgeError(
        `The precheck ran, but the ledger event for audit item ${rule} was rejected: ${event.message} Fix the ledger, then rerun \`harness judge precheck ${report.pr}\`.`,
      );
    }
  }
}

const TRACKED = ["judge-charter-review", "judge-loop-challenge"];

export async function recordTracked(
  context: CommandContext,
  ledger: Ledger,
  report: Report,
): Promise<void> {
  const { head, pr, idea } = report;
  if (head === undefined) {
    return;
  }
  const named = idea !== undefined && /^[\w.:/#@-]{1,128}$/.test(idea);
  const results = [
    ...(report.audited ?? [])
      .filter(({ rule }) => TRACKED.includes(rule))
      .map(({ rule }) => ({ kind: "guard.audit", rule, tag: "audit" })),
    ...(report.checklist ?? [])
      .filter(({ rule, result }) => TRACKED.includes(rule) && result === "pass")
      .map(({ rule }) => ({ kind: "guard.pass", rule, tag: "pass" })),
    ...(report.upstreamPass === undefined
      ? []
      : [{ kind: "guard.pass", rule: UPSTREAM_RULE, tag: "pass" }]),
  ];
  const events = results.length === 0 ? [] : (await ledger.list({})).events;
  for (const { kind, rule, tag } of results) {
    const id = `judge.${tag}:${pr}:${head}:${rule}`;
    const newest = events.findLast((e) => e.number === pr && e.label === rule);
    if (newest?.id === id) {
      continue;
    }
    const event = await ledger.record({
      source: "github",
      kind,
      occurredAt: context.deps.clock.now().toISOString(),
      label: rule,
      id,
      number: pr,
      ...(named ? { idea } : {}),
    });
    if (!event.ok) {
      throw new JudgeError(
        `The check ran, but a ledger event for ${rule} was rejected: ${event.message} Fix the ledger, then rerun the check.`,
      );
    }
  }
}

export async function record(
  context: CommandContext,
  report: Report,
  app = false,
): Promise<void> {
  if (app) {
    return;
  }
  const ledger = await openJudgeLedger(context);
  await recordVerdict(context, ledger, report);
  await recordAudits(context, ledger, report);
  await recordTracked(context, ledger, report);
  await recordEvidence(context, ledger, report);
}

async function recordVerdict(
  context: CommandContext,
  ledger: Ledger,
  report: Report,
): Promise<void> {
  const { deps } = context;
  const idea = report.idea;
  const label = `${report.pattern ?? "none"}:${report.ok ? "pass" : "fail"}`;
  const logged = await ledger.list({ kind: "precheck" });
  const newest = logged.events.filter((e) => e.number === report.pr).at(-1);
  if (newest?.label === label) {
    return;
  }
  const event = await ledger.record({
    source: "github",
    kind: "precheck",
    occurredAt: deps.clock.now().toISOString(),
    number: report.pr,
    label,
    ...(idea !== undefined && /^[\w.:/#@-]{1,128}$/.test(idea) ? { idea } : {}),
  });
  if (!event.ok) {
    throw new JudgeError(
      `The precheck ran, but its ledger event was rejected: ${event.message} Fix the ledger, then rerun \`harness judge precheck ${report.pr}\`.`,
    );
  }
}

export const ownerOf = (repo: string): string => repo.split("/")[0] ?? repo;

export async function reviewersOf(
  context: CommandContext,
  repo: string,
): Promise<string[]> {
  const { deps } = context;
  const flag = context.options["reviewer"];
  if (flag !== undefined) {
    return reviewersFor({ flag: String(flag), owner: ownerOf(repo) });
  }
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    throw new JudgeError(
      "Cannot find the main checkout from the harness bundle's location, so there is no harness config to read reviewers from. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository, or pass --reviewer <login>.",
    );
  }
  const config = await harnessConfigOf(
    context,
    main,
    "The judge reads whom to trust from this file; fix it, or pass --reviewer <login>.",
  );
  return reviewersFor({
    configured: config?.reviewerLogins,
    owner: config?.ownerLogin ?? ownerOf(repo),
  });
}

export function failed(context: CommandContext, error: unknown): number {
  if (!(error instanceof JudgeError)) {
    throw error;
  }
  context.deps.stderr(
    `${context.json ? `${JSON.stringify({ error: error.message })}\n` : ""}${error.message}\n`,
  );
  return FAILED;
}

export {
  repoOf,
  targetOf,
  type RepositoryMode,
  type RepositoryTarget,
} from "./judge-target.js";
