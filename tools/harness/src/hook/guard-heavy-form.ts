import {
  openExpansionRefusal,
  heavyRunTail,
  joinWords,
  wrapperRefusal,
} from "../heavy/index.js";
import { withoutDataHeredocs } from "./guard-role-heredoc.js";
import { splitOpenSegments } from "./guard-shell.js";
import {
  block,
  type Finding,
  type GuardContext,
  type Verdict,
} from "./guard-verdict.js";

const HARNESS_WORD = /(^|\/)harness(\.mjs)?$/;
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

const ASSIGNMENT = /^[A-Za-z_]\w*=/;
const LAUNCHERS = new Set(["env", "node"]);

function commandStart(segment: readonly string[]): number {
  let at = 0;
  while (
    at < segment.length &&
    (ASSIGNMENT.test(segment[at] ?? "") || LAUNCHERS.has(segment[at] ?? ""))
  ) {
    at += 1;
  }
  return at;
}

function namesHeavyRun(segment: readonly string[]): boolean {
  const at = commandStart(segment);
  return (
    HARNESS_WORD.test(segment[at] ?? "") &&
    segment[at + 1] === "harness" &&
    segment[at + 2] === "heavy-run" &&
    !asksForHelp(segment, at)
  );
}

export async function heavyRunFindings(
  command: string,
  ctx: GuardContext,
  judge: (command: string, ctx: GuardContext) => Promise<Verdict>,
): Promise<Finding[]> {
  const found: Finding[] = [];
  for (const { words, open } of splitOpenSegments(
    withoutDataHeredocs(command),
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
  const tail = heavyRunTail(segment);
  if (tail === undefined || tail.length === 0) {
    return namesHeavyRun(segment)
      ? [block("heavy-run-form", SEPARATOR_MESSAGE)]
      : [];
  }
  const refusal =
    wrapperRefusal(tail) ??
    openExpansionRefusal(tail, open.slice(open.length - tail.length));
  const verdict = await judge(joinWords(tail), ctx);
  const found: Finding[] =
    refusal === undefined ? [] : [block("heavy-run", refusal)];
  return verdict.action === "allow" ? found : [...found, verdict];
}
