import { writeIssueBlocks } from "../decision/index.js";
import {
  loopScorecardOn,
  renderScorecard,
  scorecardOf,
  SCORECARD_BLOCK,
  ScorecardError,
  shorterScorecard,
  type Scorecard,
} from "../goal/index.js";
import { ghJson, OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { scorecardHelp } from "./flow-scorecard-help.js";
import { readScorecardSource } from "./flow-scorecard-reads.js";

const FAILED = 1;
const FLAG_OFF =
  "The loop-scorecard flag is off in the local overlay, so nothing was written. Read the figures with harness flow scorecard --dry-run; turn the flag on after its recorded outcome with harness flag activate.";
const WRITTEN = "Wrote the scorecard into the owner-items issue.";
const DRY_RUN = "Dry run: nothing written.";

function fail({ json, deps }: CommandContext, message: string): number {
  deps.stderr(
    json ? `${JSON.stringify({ error: message })}\n` : `${message}\n`,
  );
  return FAILED;
}

function field(value: unknown, name: string): string {
  const found = (value as Record<string, unknown> | null)?.[name];
  return typeof found === "string" ? found : "";
}

interface Target {
  readonly repo: string;
  readonly issue: number;
  readonly cwd: string;
}

async function measure(
  context: CommandContext,
): Promise<{ target: Target; card: Scorecard } | { error: string }> {
  const { deps } = context;
  const view = await ghJson(deps.runner, "repo view", [
    "repo",
    "view",
    "--json",
    "nameWithOwner",
  ]);
  const repo = field(view, "nameWithOwner");
  if (repo === "") {
    return {
      error:
        typeof view === "string"
          ? view
          : "gh repo view printed no nameWithOwner for this checkout. Check gh auth status and the checkout's remote, then rerun.",
    };
  }
  const issue = await ghJson(deps.runner, "owner-items issue", [
    "issue",
    "view",
    String(OWNER_ITEMS_ISSUE),
    "--repo",
    repo,
    "--json",
    "body",
  ]);
  if (typeof issue === "string") {
    return { error: issue };
  }
  const now = deps.clock.now();
  const source = await readScorecardSource(context, repo, now);
  if ("error" in source) {
    return source;
  }
  const target = { repo, issue: OWNER_ITEMS_ISSUE, cwd: await deps.root() };
  return { target, card: scorecardOf(source, field(issue, "body"), now) };
}

export const scorecard: Command = {
  help: scorecardHelp,
  summary:
    "write the weekly loop scorecard into its marked block of the owner-items issue (#1923), posting no comment; --dry-run prints it and writes nothing",
  options: { "dry-run": "boolean" },
  async run(context: CommandContext) {
    const { deps, json, options } = context;
    const dryRun = options["dry-run"] === true;
    if (!dryRun && !(await loopScorecardOn(deps.fs, await deps.root()))) {
      return fail(context, FLAG_OFF);
    }
    try {
      const measured = await measure(context);
      if ("error" in measured) {
        return fail(context, measured.error);
      }
      const { target, card } = measured;
      const block = renderScorecard(card);
      if (!dryRun) {
        const written = await writeIssueBlocks(deps.runner, target, [
          {
            name: SCORECARD_BLOCK,
            content: block,
            shorter: [shorterScorecard(card)],
          },
        ]);
        if (!written.ok) {
          return fail(context, written.error);
        }
      }
      deps.stdout(
        json
          ? `${JSON.stringify({ ...card, dryRun, written: !dryRun })}\n`
          : `${block}\n${dryRun ? DRY_RUN : WRITTEN}\n`,
      );
      return 0;
    } catch (error) {
      if (error instanceof ScorecardError) {
        return fail(context, error.message);
      }
      throw error;
    }
  },
};
