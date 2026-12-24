import {
  openExpansionRefusal,
  heavyRunTail,
  joinWords,
  launchAt,
  wrapperRefusal,
} from "../heavy/index.js";
import { shellOutsideBodies } from "./guard-heredoc.js";
import { substituted } from "./guard-role-merge.js";
import { withoutDataHeredocs } from "./guard-role-heredoc.js";
import {
  type OpenSegment,
  scriptOf,
  splitOpenSegments,
} from "./guard-shell.js";
import {
  block,
  type Finding,
  type GuardContext,
  type Verdict,
} from "./guard-verdict.js";

const HELP_FLAGS = ["--help", "-h"];

const SEPARATOR_MESSAGE =
  "The heavy run has no command to run: no `--` comes before its command, or nothing follows the `--`. " +
  "Without the command, the guard cannot judge what would run. " +
  "Instead, put `--` before the command to run, then its arguments, and send the whole line again.";

function asksForHelp(segment: readonly string[], at: number): boolean {
  return (
    HELP_FLAGS.includes(segment[at + 3] ?? "") || segment[at - 1] === "help"
  );
}

export function heavySegments(command: string): OpenSegment[] {
  return [command, ...substituted(command)].flatMap((text) =>
    splitOpenSegments(text).flatMap((segment) => [
      segment,
      ...scriptSegments(segment.words),
    ]),
  );
}

function scriptSegments(words: readonly string[]): OpenSegment[] {
  const script = scriptOf(words);
  return script === undefined ? [] : heavySegments(script);
}

export async function heavyRunFindings(
  command: string,
  ctx: GuardContext,
  judge: (command: string, ctx: GuardContext) => Promise<Verdict>,
): Promise<Finding[]> {
  const found: Finding[] = [];
  for (const { words, open } of heavySegments(
    withoutDataHeredocs(shellOutsideBodies(command)),
  )) {
    found.push(...(await segmentFindings(words, open, ctx, judge)));
  }
  return found;
}

async function segmentFindings(
  segment: readonly string[],
  open: readonly boolean[],
  ctx: GuardContext,
  judge: (command: string, ctx: GuardContext) => Promise<Verdict>,
): Promise<Finding[]> {
  const at = launchAt(segment);
  if (at === undefined) {
    return [];
  }
  const tail = heavyRunTail(segment);
  if (tail === undefined || tail.length === 0) {
    return asksForHelp(segment, at)
      ? []
      : [block("heavy-run-form", SEPARATOR_MESSAGE)];
  }
  const refusal =
    wrapperRefusal(tail) ??
    openExpansionRefusal(tail, open.slice(open.length - tail.length));
  const verdict = await judge(joinWords(tail), ctx);
  const found: Finding[] =
    refusal === undefined ? [] : [block("heavy-run", refusal)];
  return verdict.action === "allow" ? found : [...found, verdict];
}
