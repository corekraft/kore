// `products apply`: gives each open issue in the product table one product-<slug>
// label (plan 18 Step 4, ADR 0193, #2283). The table, the planner and the gh calls
// live in the products domain; this file reads the flags, prints the plan and maps
// a refusal to exit 1.

import { join } from "node:path";
import {
  ProductsError,
  applyLabelPlan,
  parseProductTable,
  planProductLabels,
  readProductState,
  type LabelPlan,
} from "../products/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { applyHelp } from "./products-help.js";

const FAILED = 1;
const CONTEXT_MAP = "docs/domains/context-map.md";
const OVERRIDE = /^#?(\d+)=([a-z][a-z0-9-]*)$/;

/** The repository the labels live in, named by the flag and never defaulted. */
function repoOf(options: CommandContext["options"]): string {
  const value = options["repo"];
  if (typeof value !== "string" || value.trim() === "") {
    throw new ProductsError(
      "Missing --repo: product labels change a repository's labels and issues, so it is named explicitly, never by default. Rerun with --repo <owner/name>.",
    );
  }
  return value.trim();
}

/** The corrections the --override flags name, each once: issue number to product slug. */
function overridesOf(values: readonly string[]): Map<number, string> {
  const overrides = new Map<number, string>();
  for (const value of values) {
    const match = OVERRIDE.exec(value.trim());
    if (match === null) {
      throw new ProductsError(
        `--override "${value}" must be <issue>=<slug>, such as 1565=factory.`,
      );
    }
    const number = Number(match[1]);
    if (overrides.has(number)) {
      throw new ProductsError(
        `--override names issue #${number} twice; keep one.`,
      );
    }
    overrides.set(number, match[2] ?? "");
  }
  return overrides;
}

/** One text line per change, then one per skipped issue; a dry run says so, a real run reports what it did. */
function linesOf(plan: LabelPlan, dryRun: boolean): string[] {
  const lines = [
    ...plan.creates.map(
      (create) => `${dryRun ? "would create" : "created"} label ${create.name}`,
    ),
    ...plan.writes.map((write) => {
      const edits = [
        ...write.add.map((label) => `add ${label}`),
        ...write.remove.map((label) => `remove ${label}`),
      ];
      return `${dryRun ? "would edit" : "edited"} #${write.number}: ${edits.join(", ")}`;
    }),
    ...plan.skipped.map((skip) => `skipped #${skip.number}: ${skip.reason}`),
  ];
  if (plan.creates.length === 0 && plan.writes.length === 0) {
    lines.push(
      "no changes: every table item already carries its product label",
    );
  }
  if (dryRun) {
    lines.push("dry run: nothing was written");
  }
  return lines;
}

/** Reads the table and the repository, plans the labels, applies them unless it is a dry run, and prints the plan. */
async function runApply(context: CommandContext): Promise<number> {
  const { deps, json, options } = context;
  const repo = repoOf(options);
  const overrides = overridesOf(context.lists?.["override"] ?? []);
  const dryRun = options["dry-run"] === true;
  const root = await deps.root();
  const rows = parseProductTable(
    await deps.fs.readFile(join(root, CONTEXT_MAP)),
  );
  const state = await readProductState(deps.runner, root, repo);
  const plan = planProductLabels({
    rows,
    openIssues: state.issues,
    existingLabels: state.labels,
    overrides,
  });
  if (!dryRun) {
    await applyLabelPlan(deps.runner, root, repo, plan);
  }
  if (json) {
    deps.stdout(`${JSON.stringify({ repo, dryRun, ...plan })}\n`);
  } else {
    for (const line of linesOf(plan, dryRun)) {
      deps.stdout(`${line}\n`);
    }
  }
  return 0;
}

/** Reports a refusal this command names, with its fix, and exits 1; anything else is a bug and propagates. */
async function guardedApply(context: CommandContext): Promise<number> {
  try {
    return await runApply(context);
  } catch (error) {
    if (!(error instanceof ProductsError)) {
      throw error;
    }
    const { deps, json } = context;
    deps.stderr(
      json
        ? `${JSON.stringify({ error: error.message })}\n`
        : `${error.message}\n`,
    );
    return FAILED;
  }
}

/** The products domain's commands: its one command, `products apply`. */
export const productCommands = {
  apply: {
    summary:
      "give each open issue in the product table one product-<slug> label; --dry-run prints the changes without making them",
    options: { "dry-run": "boolean", repo: "string", override: "list" },
    help: applyHelp,
    run: guardedApply,
  },
} satisfies Record<string, Command>;
