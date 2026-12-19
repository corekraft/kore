import { join } from "node:path";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import { FlagError } from "../flag/index.js";
import { GuardrailError, modeOf, readInventory } from "../guardrail/index.js";
import { linkedIssuesOf } from "../products/index.js";
import {
  applyFactoryBudget,
  factoryBudgetOn,
  recordFactoryVerdicts,
  type FactoryOutcome,
} from "../queue/index.js";
import type { CliDeps } from "../runtime/index.js";

const RULE = "factory-budget";
const PULLS_PATH = "repos/{owner}/{repo}/pulls?state=open&per_page=100";
const PULLS_COMMAND = `api ${PULLS_PATH} --paginate --slurp`;
const ISSUE_CAP = 1000;
const TICKET = /^#([1-9]\d{0,8})$/;

interface Labelled {
  readonly number: number;
  readonly labels: readonly string[];
}

export interface ShareReading {
  readonly share: number | null;
  readonly limit: number;
}

export type ShareOf = (inFlight: readonly Labelled[]) => ShareReading;

type Deps = Pick<CliDeps, "fs" | "runner" | "clock" | "ids" | "stderr">;

const NEXT_SPAWN = "the next spawn of a writer records its own verdict.";
const UNRESOLVED = `This launch's verdict stays unresolved, and a later record cannot repair it; ${NEXT_SPAWN}`;
const UNRECORDED = `This launch's verdict stays unrecorded, and a later record cannot repair it; ${NEXT_SPAWN}`;

class FactoryReadError extends Error {
  readonly fix: string;

  constructor(message: string, fix: string) {
    super(message);
    this.fix = fix;
  }
}

function ticketOf(role: string, idea: string | undefined): number | undefined {
  if (role !== "writer" || idea === undefined) {
    return undefined;
  }
  const match = TICKET.exec(idea);
  return match === null ? undefined : Number(match[1]);
}

function listOf(stdout: string, command: string, what: string): unknown[] {
  let rows: unknown;
  try {
    rows = JSON.parse(stdout);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw unlistable(command, what);
    }
    throw error;
  }
  if (!Array.isArray(rows)) {
    throw unlistable(command, what);
  }
  return rows;
}

function unlistable(command: string, what: string): FactoryReadError {
  return new FactoryReadError(
    `gh ${command} printed output that is not a JSON list of ${what}`,
    `Run \`gh ${command}\` by hand to see what it prints, and fix the cause. ${UNRESOLVED}`,
  );
}

async function ghRows(
  deps: Deps,
  main: string,
  args: readonly string[],
  cap: number,
  what: string,
): Promise<Record<string, unknown>[]> {
  const command = args.slice(0, 2).join(" ");
  const done = await deps.runner.run("gh", [...args], { cwd: main });
  if (done.code !== 0) {
    throw new FactoryReadError(
      `gh ${command} failed: ${done.stderr.trim() || "no output"}`,
      `Check gh auth status and the network. ${UNRESOLVED}`,
    );
  }
  const rows = listOf(done.stdout, command, what);
  if (rows.length >= cap) {
    throw new FactoryReadError(
      `gh listed ${cap} ${what}, the most this read takes, so the factory share could be wrong`,
      `Close or merge ${what} until fewer than ${cap} are open. ${UNRESOLVED}`,
    );
  }
  return rows.filter(
    (row): row is Record<string, unknown> =>
      typeof row === "object" && row !== null,
  );
}

async function openIssues(deps: Deps, main: string): Promise<Labelled[]> {
  const rows = await ghRows(
    deps,
    main,
    [
      "issue",
      "list",
      "--state",
      "open",
      "--json",
      "number,labels",
      "--limit",
      String(ISSUE_CAP),
    ],
    ISSUE_CAP,
    "open issues",
  );
  return rows.flatMap(({ number, labels }) =>
    typeof number === "number" && Array.isArray(labels)
      ? [
          {
            number,
            labels: labels.flatMap((label: unknown) => {
              const name = (label as { name?: unknown } | null)?.name;
              return typeof name === "string" ? [name] : [];
            }),
          },
        ]
      : [],
  );
}

function pagesOf(stdout: string): unknown[][] {
  let pages: unknown;
  try {
    pages = JSON.parse(stdout);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw unlistable(PULLS_COMMAND, "open pull requests");
    }
    throw error;
  }
  if (!Array.isArray(pages) || !pages.every(Array.isArray)) {
    throw unlistable(PULLS_COMMAND, "open pull requests");
  }
  return pages;
}

async function openPullBodies(deps: Deps, main: string): Promise<string[]> {
  const done = await deps.runner.run(
    "gh",
    ["api", PULLS_PATH, "--paginate", "--slurp"],
    { cwd: main },
  );
  if (done.code !== 0) {
    throw new FactoryReadError(
      `gh ${PULLS_COMMAND} failed: ${done.stderr.trim() || "no output"}`,
      `Check gh auth status and the network. ${UNRESOLVED}`,
    );
  }
  return pagesOf(done.stdout)
    .flat()
    .map((row) => {
      const body =
        typeof row === "object" && row !== null
          ? (row as { body?: unknown }).body
          : undefined;
      return typeof body === "string" ? body : "";
    });
}

async function verdictOf(
  deps: Deps,
  main: string,
  ticket: number,
  shareOf: ShareOf,
): Promise<FactoryOutcome | undefined> {
  if (!(await factoryBudgetOn(deps.fs, main))) {
    return undefined;
  }
  const inventory = await readInventory((path) => deps.fs.readFile(path), main);
  const mode = inventory.guardrails.some((g) => g.rule === RULE)
    ? modeOf(inventory, RULE)
    : "audit";
  if (mode !== "audit") {
    return undefined;
  }
  const issues = await openIssues(deps, main);
  const labels = issues.find(({ number }) => number === ticket)?.labels;
  if (labels === undefined) {
    return undefined;
  }
  const linked = new Set(
    (await openPullBodies(deps, main)).flatMap((body) => linkedIssuesOf(body)),
  );
  const share = shareOf(issues.filter(({ number }) => linked.has(number)));
  const { refused } = applyFactoryBudget(
    [{ number: ticket }],
    new Map([[ticket, labels]]),
    share,
  );
  return refused.length === 0 ? "kept" : "refused";
}

const isFileError = (error: unknown): error is Error =>
  error instanceof Error &&
  typeof (error as NodeJS.ErrnoException).code === "string" &&
  typeof (error as NodeJS.ErrnoException).errno === "number";

function isExpectedReadFailure(error: unknown): error is Error {
  return (
    error instanceof FactoryReadError ||
    error instanceof GuardrailError ||
    error instanceof FlagError ||
    isFileError(error)
  );
}

function readFixOf(error: Error): string {
  if (error instanceof FactoryReadError) {
    return error.fix;
  }
  if (error instanceof GuardrailError) {
    return `Fix the guardrail inventory the error names. ${UNRESOLVED}`;
  }
  if (error instanceof FlagError) {
    return `Fix the local flag overlay the error names. ${UNRESOLVED}`;
  }
  return `Fix the file or permission the error names. ${UNRESOLVED}`;
}

async function outcomeOf(
  deps: Deps,
  main: string,
  ticket: number,
  shareOf: ShareOf,
): Promise<FactoryOutcome | undefined> {
  try {
    return await verdictOf(deps, main, ticket, shareOf);
  } catch (error) {
    if (!isExpectedReadFailure(error)) {
      throw error;
    }
    deps.stderr(
      `Warning: the factory budget for #${ticket} could not be read (${error.message}). The session still starts. ${readFixOf(error)}\n`,
    );
    return "unreadable";
  }
}

function warn(deps: Deps, outcome: FactoryOutcome, ticket: number): void {
  if (outcome === "refused") {
    deps.stderr(
      `Warning: #${ticket} is a factory ticket over the factory share limit (the factory-budget guardrail, in audit). The session starts anyway and is recorded as an override. Take a ticket that is not a factory ticket, or wait until the share falls under the limit; \`harness queue lanes-ready <lane>\` prints the share and the limit.\n`,
    );
  }
}

export async function recordFactoryTicket(
  deps: Deps,
  main: string,
  role: string,
  idea: string | undefined,
  shareOf: ShareOf,
): Promise<void> {
  const ticket = ticketOf(role, idea);
  if (ticket === undefined) {
    return;
  }
  const outcome = await outcomeOf(deps, main, ticket, shareOf);
  if (outcome === undefined) {
    return;
  }
  warn(deps, outcome, ticket);
  try {
    const ledger = new Ledger(
      deps.fs,
      deps.clock,
      deps.ids,
      join(main, DEFAULT_LEDGER),
    );
    const rejected = await recordFactoryVerdicts(
      ledger,
      deps.clock.now().toISOString(),
      [{ ticket, outcome }],
      "spawn",
    );
    if (rejected !== undefined) {
      deps.stderr(
        `Warning: the factory budget for #${ticket} was read, but its ledger event was rejected: ${rejected} The session still starts. Fix the cause the ledger names. ${UNRECORDED}\n`,
      );
    }
  } catch (error) {
    if (!isFileError(error)) {
      throw error;
    }
    deps.stderr(
      `Warning: the factory budget for #${ticket} could not be appended to the ledger (${error.message}). The session still starts. Fix the file the error names. ${UNRECORDED}\n`,
    );
  }
}
