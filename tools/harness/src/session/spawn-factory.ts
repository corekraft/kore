import { join } from "node:path";
import { DEFAULT_LEDGER, Ledger } from "../ledger/index.js";
import { modeOf, readInventory } from "../guardrail/index.js";
import { linkedIssuesOf } from "../products/index.js";
import {
  applyFactoryBudget,
  factoryBudgetOn,
  factoryShare,
  recordFactoryVerdicts,
  type FactoryOutcome,
  type Labelled,
} from "../queue/index.js";
import type { CliDeps } from "../runtime/index.js";

const RULE = "factory-budget";
const PR_CAP = 200;
const ISSUE_CAP = 1000;
const TICKET = /^#([1-9]\d{0,8})$/;

type Deps = Pick<CliDeps, "fs" | "runner" | "clock" | "ids" | "stderr">;

function ticketOf(role: string, idea: string | undefined): number | undefined {
  if (role !== "writer" || idea === undefined) {
    return undefined;
  }
  const match = TICKET.exec(idea);
  return match === null ? undefined : Number(match[1]);
}

async function ghRows(
  deps: Deps,
  main: string,
  args: readonly string[],
  cap: number,
  what: string,
): Promise<Record<string, unknown>[]> {
  const done = await deps.runner.run("gh", [...args], { cwd: main });
  if (done.code !== 0) {
    throw new Error(
      `gh ${args.slice(0, 2).join(" ")} failed: ${done.stderr.trim() || "no output"}`,
    );
  }
  const rows: unknown = JSON.parse(done.stdout);
  if (!Array.isArray(rows)) {
    throw new Error(`gh returned unreadable ${what}`);
  }
  if (rows.length >= cap) {
    throw new Error(
      `gh listed ${cap} ${what}, the most this read takes, so the factory share could be wrong`,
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

async function openPullBodies(deps: Deps, main: string): Promise<string[]> {
  const rows = await ghRows(
    deps,
    main,
    [
      "pr",
      "list",
      "--state",
      "open",
      "--json",
      "number,body",
      "--limit",
      String(PR_CAP),
    ],
    PR_CAP,
    "open pull requests",
  );
  return rows.map(({ body }) => (typeof body === "string" ? body : ""));
}

async function verdictOf(
  deps: Deps,
  main: string,
  ticket: number,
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
  const share = factoryShare(issues.filter(({ number }) => linked.has(number)));
  const { refused } = applyFactoryBudget(
    [{ number: ticket }],
    new Map([[ticket, labels]]),
    share,
  );
  return refused.length === 0 ? "kept" : "refused";
}

async function outcomeOf(
  deps: Deps,
  main: string,
  ticket: number,
): Promise<FactoryOutcome | undefined> {
  try {
    return await verdictOf(deps, main, ticket);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    deps.stderr(
      `Warning: the factory budget for #${ticket} could not be read (${cause}). It is recorded as unresolved in the audit window, and the session still starts. Check gh auth status, then rerun session spawn.\n`,
    );
    return "unreadable";
  }
}

function warn(deps: Deps, outcome: FactoryOutcome, ticket: number): void {
  if (outcome === "refused") {
    deps.stderr(
      `Warning: #${ticket} is a factory ticket over the factory share limit (the factory-budget guardrail, in audit). The session starts anyway and is recorded as an override.\n`,
    );
  }
}

export async function recordFactoryTicket(
  deps: Deps,
  main: string,
  role: string,
  idea: string | undefined,
): Promise<void> {
  const ticket = ticketOf(role, idea);
  if (ticket === undefined) {
    return;
  }
  const outcome = await outcomeOf(deps, main, ticket);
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
    );
    if (rejected !== undefined) {
      deps.stderr(
        `Warning: the factory budget for #${ticket} was read, but its ledger event was rejected: ${rejected} The session still starts.\n`,
      );
    }
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    deps.stderr(
      `Warning: the factory budget for #${ticket} could not be appended to the ledger (${cause}). The session still starts.\n`,
    );
  }
}
