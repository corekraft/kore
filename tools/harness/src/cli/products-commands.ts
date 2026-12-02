// The products domain's commands (plan 18 Step 4, ADR 0193). `products apply` gives each
// open issue in the product table one product-<slug> label (#2283); `products check`
// audits that every open issue carries exactly one (#2284); `products pr-paths` audits
// that a pull request's changed paths stay inside its product (#2286). The table, the
// planner, the audits and the gh calls live in the products domain; these files read the
// flags, print the result and map a refusal to exit 1.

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
import { checkCommand } from "./products-check-command.js";
import { prPathsCommand } from "./products-pr-paths-command.js";
import { applyHelp } from "./products-help.js";
import { guardRefusals, repoOf } from "./products-support.js";

const CONTEXT_MAP = "docs/domains/context-map.md";
const OVERRIDE = /^#?(\d+)=([a-z][a-z0-9-]*)$/;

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
  const repo = repoOf(
    options,
    "product labels change a repository's labels and issues, so it is named explicitly, never by default.",
  );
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

/** The products domain's commands: `products apply` (labels), `products check` (the label audit) and `products pr-paths` (the pull-request audit). */
export const productCommands = {
  apply: {
    summary:
      "give each open issue in the product table one product-<slug> label; --dry-run prints the changes without making them",
    options: { "dry-run": "boolean", repo: "string", override: "list" },
    help: applyHelp,
    run: (context: CommandContext) => guardRefusals(context, runApply),
  },
  check: checkCommand,
  "pr-paths": prPathsCommand,
} satisfies Record<string, Command>;
