import { flowMetricNames } from "../flow/index.js";
import {
  foreignCheckout,
  type CliDeps,
  type Command,
  type CommandContext,
  type ForeignCheckout,
} from "../runtime/index.js";
import { createHelp, listHelp, showHelp, syncHelp } from "./commands-help.js";
import { attachGuard } from "./guard.js";
import {
  IdeaError,
  harnessHypothesis,
  scalar,
  type IdeaRecord,
  type NewIdea,
} from "./record.js";
import { IdeaRepository } from "./repository.js";
import { syncIssue } from "./sync.js";
import { attachTier, tierFromFlags } from "./tier.js";

const FAILED = 1;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function rootOf(deps: CliDeps): Promise<string> {
  return await deps.root().catch((cause: unknown) => {
    throw new IdeaError(cause instanceof Error ? cause.message : String(cause));
  });
}

async function repository({ deps }: CommandContext): Promise<IdeaRepository> {
  return new IdeaRepository(deps.fs, deps.clock, await rootOf(deps));
}

function refusedWrite(command: string, foreign: ForeignCheckout): string {
  const { worktree, checkout } = foreign;
  return (
    `harness ${command} would write into ${checkout}, another checkout of this repository, ` +
    `from the worktree ${worktree}. Run \`node skills/bin/harness.mjs ${command}\` ` +
    `from ${worktree}, which runs that worktree's own bundle (build it with ` +
    "`mise run harness-build` if it is missing), and leave CLAUDE_PROJECT_DIR " +
    `unset or set to ${worktree}.`
  );
}

async function writableRepository(
  { deps }: CommandContext,
  command: string,
): Promise<IdeaRepository> {
  const root = await rootOf(deps);
  const foreign = await foreignCheckout(deps, deps.cwd, root);
  if (foreign !== undefined) {
    throw new IdeaError(refusedWrite(command, foreign));
  }
  return new IdeaRepository(deps.fs, deps.clock, root);
}

async function guarded(
  { json, deps }: CommandContext,
  action: () => Promise<void>,
): Promise<number> {
  try {
    await action();
    return 0;
  } catch (error) {
    if (!(error instanceof IdeaError)) {
      throw error;
    }
    const prefix = json ? `${JSON.stringify({ error: error.message })}\n` : "";
    deps.stderr(`${prefix}${error.message}\n`);
    return FAILED;
  }
}

function text(options: CommandContext["options"], key: string) {
  const value = options[key];
  return typeof value === "string" ? value : undefined;
}

function slugOf(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
}

function describe(record: IdeaRecord): string {
  const lines = [
    `Idea ${record.number}: ${record.title}`,
    `Date: ${record.date}`,
    `Summary: ${record.summary}`,
    `Hypothesis: ${record.hypothesis}`,
    `Expected outcome: ${record.expectedOutcome}`,
    `Measurement: ${record.measurement}`,
    `Safety pattern: ${record.safetyPattern}`,
  ];
  for (const [label, value] of [
    ["Outcome", record.outcome],
    ["Issue", record.issue],
    ["Parent", record.parent],
  ] as const) {
    if (value !== undefined) {
      lines.push(`${label}: ${value}`);
    }
  }
  if (record.harness !== undefined) {
    const { metric, direction, window } = record.harness;
    lines.push(`Harness hypothesis: ${metric} ${direction} within ${window}`);
    if (record.harness.tier !== undefined) {
      const { fields, guardMetric } = record.harness.tier;
      lines.push(
        `Tier change: ${fields.join(", ")}, guarded by ${guardMetric}`,
      );
    }
    if (record.harness.guardMetric !== undefined) {
      lines.push(`Guard metric: ${record.harness.guardMetric}`);
    }
  }
  lines.push(`File: ${record.path}`);
  return `${lines.join("\n")}\n`;
}

function parseNewIdea(options: CommandContext["options"]): {
  slug: string;
  idea: NewIdea;
} {
  const title = scalar("title", text(options, "title"));
  const slug = text(options, "slug") ?? slugOf(title);
  if (!SLUG.test(slug)) {
    throw new IdeaError(
      `Slug "${slug}" is invalid; use lowercase letters, digits and single hyphens, e.g. cache-probe-results.`,
    );
  }
  const idea: NewIdea = {
    title,
    summary: scalar("summary", text(options, "summary") ?? title),
    hypothesis: scalar("hypothesis", text(options, "hypothesis")),
    expectedOutcome: scalar(
      "expected-outcome",
      text(options, "expected-outcome"),
    ),
    measurement: scalar("measurement", text(options, "measurement")),
    safetyPattern: scalar("safety-pattern", text(options, "safety-pattern")),
  };
  for (const key of ["issue", "parent"] as const) {
    const value = text(options, key);
    if (value !== undefined) {
      idea[key] = scalar(key, value);
    }
  }
  const metrics = flowMetricNames();
  const harness = harnessHypothesis(
    {
      kind: text(options, "kind"),
      metric: text(options, "metric"),
      direction: text(options, "direction"),
      window: text(options, "window"),
    },
    metrics,
  );
  const tierChange = text(options, "tier-change");
  const guardMetric = text(options, "guard-metric");
  const hypothesis = attachGuard(
    attachTier(harness, tierFromFlags({ tierChange, guardMetric })),
    { guardMetric, tierChange, metrics },
  );
  if (hypothesis !== undefined) {
    idea.harness = hypothesis;
  }
  return { slug, idea };
}

const create: Command = {
  summary: "create the next numbered idea record and index it",
  options: {
    title: "string",
    slug: "string",
    summary: "string",
    hypothesis: "string",
    "expected-outcome": "string",
    measurement: "string",
    "safety-pattern": "string",
    issue: "string",
    parent: "string",
    kind: "string",
    metric: "string",
    direction: "string",
    window: "string",
    "tier-change": "string",
    "guard-metric": "string",
  },
  help: createHelp,
  run(context) {
    return guarded(context, async () => {
      const { slug, idea } = parseNewIdea(context.options);
      const { created, record } = await (
        await writableRepository(context, "idea new")
      ).create(slug, idea);
      context.deps.stdout(
        context.json
          ? `${JSON.stringify({ created, ...record })}\n`
          : `${created ? "Created" : "Already exists:"} ${record.path}\n`,
      );
    });
  },
};

const show: Command = {
  summary: "print one idea record",
  options: { idea: "string" },
  help: showHelp,
  run(context) {
    return guarded(context, async () => {
      const ref = text(context.options, "idea");
      if (ref === undefined || ref.trim() === "") {
        throw new IdeaError(
          "Missing --idea; run `harness idea show --idea <number or slug>`, or `harness idea list` to see the ideas.",
        );
      }
      const record = await (await repository(context)).get(ref.trim());
      context.deps.stdout(
        context.json ? `${JSON.stringify(record)}\n` : describe(record),
      );
    });
  },
};

const list: Command = {
  summary: "list every idea record in number order",
  help: listHelp,
  run(context) {
    return guarded(context, async () => {
      const records = await (await repository(context)).list();
      context.deps.stdout(
        context.json
          ? `${JSON.stringify(records)}\n`
          : records
              .map((r) => `${r.number} ${r.outcome ?? "open"} ${r.title}\n`)
              .join(""),
      );
    });
  },
};

export type HarnessLabelFlag = (context: CommandContext) => Promise<boolean>;

const syncCommand = (harnessLabel: HarnessLabelFlag): Command => ({
  summary: "mirror one idea to its GitHub issue",
  options: { idea: "string" },
  help: syncHelp,
  run(context) {
    return guarded(context, async () => {
      const ref = text(context.options, "idea");
      if (ref === undefined || ref.trim() === "") {
        throw new IdeaError(
          "Missing --idea; run `harness idea sync --idea <number or slug>`, or `harness idea list` to see the ideas.",
        );
      }
      const repo = await writableRepository(context, "idea sync");
      const record = await repo.get(ref.trim());
      const result = await syncIssue(
        context.deps.runner,
        await context.deps.root(),
        record,
        await repo.source(record),
        {
          recordLink: (url) => repo.recordIssue(record, url),
          harnessLabel: await harnessLabel(context),
        },
      );
      context.deps.stdout(
        context.json
          ? `${JSON.stringify({ idea: record.number, ...result })}\n`
          : `Issue ${result.action}: ${result.issue}\n`,
      );
    });
  },
});

export function ideaCommandsWith(
  harnessLabel: HarnessLabelFlag,
): Record<string, Command> {
  return {
    new: create,
    list,
    show,
    sync: syncCommand(harnessLabel),
  };
}

export const ideaCommands: Record<string, Command> = ideaCommandsWith(() =>
  Promise.resolve(false),
);
