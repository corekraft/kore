import {
  runLightSample,
  type LightSampleRun,
  type SampledMerge,
} from "../judge/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { failed } from "./judge-shared.js";
import { sampleHelp } from "./review-sample-help.js";
import { samplePorts } from "./review-sample-io.js";

function listOf(merges: readonly SampledMerge[]): string {
  return merges.length === 0
    ? "no merge"
    : merges.map((merge) => `[${merge.title}](${merge.url})`).join(", ");
}

export function summaryOf(run: LightSampleRun): string {
  const lines = [
    `${run.dryRun ? "Dry run: would review" : "Reviewed"} ${listOf(run.pending)}.`,
    `Sample: ${run.measure.ruleBreaks} rule breaks in ${run.measure.sampled} sampled light merges.`,
  ];
  if (run.flagOff !== undefined) {
    lines.push(
      `Light path turned off: ${run.flagOff}, with issue ${run.issue ?? ""}.`,
    );
  }
  return `${lines.join("\n")}\n`;
}

export async function sampleRun(context: CommandContext): Promise<number> {
  try {
    const run = await runLightSample(
      await samplePorts(context),
      context.deps.clock.now(),
      context.options["dry-run"] === true,
    );
    context.deps.stdout(
      context.json ? `${JSON.stringify(run)}\n` : summaryOf(run),
    );
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

export const sample: Command = {
  summary:
    "review the picked light merges of the last 7 days with a Sonnet principles review; at least 60 sampled merges with more than 3 percent rule breaks is the limit that turns the light path off, through a break issue and a flag-off pull request",
  options: { "dry-run": "boolean" },
  help: sampleHelp,
  run: sampleRun,
};
