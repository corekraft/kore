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

function unwrapSubshell(segment: OpenSegment): OpenSegment {
  const { words, open } = segment;
  const last = words.length - 1;
  const kept = words.flatMap((word, at) => {
    const leading = at === 0 ? word.replace(/^\(+/, "") : word;
    const text = at === last ? leading.replace(/\)+$/, "") : leading;
    return text === "" ? [] : [{ text, open: open[at] ?? false }];
  });
  return {
    ...segment,
    words: kept.map((item) => item.text),
    open: kept.map((item) => item.open),
  };
}

function leadingParens(words: readonly string[]): number {
  return (words[0] ?? "").match(/^\(*/)?.[0].length ?? 0;
}

function trailingParens(words: readonly string[]): number {
  return (words.at(-1) ?? "").match(/\)*$/)?.[0].length ?? 0;
}

function textSegments(text: string, scoped: boolean): OpenSegment[] {
  let depth = 0;
  return splitOpenSegments(text).flatMap((segment) => {
    const inside = scoped || depth > 0 || leadingParens(segment.words) > 0;
    depth = Math.max(
      0,
      depth + leadingParens(segment.words) - trailingParens(segment.words),
    );
    const plain = unwrapSubshell(segment);
    const here = inside ? { ...plain, scoped: true } : plain;
    return [here, ...scriptSegments(here.words)];
  });
}

function heavySegments(command: string, scoped = false): OpenSegment[] {
  return [
    ...textSegments(command, scoped),
    ...substituted(command).flatMap((text) => textSegments(text, true)),
  ];
}

export function heavyScanSegments(command: string): OpenSegment[] {
  return heavySegments(withoutDataHeredocs(shellOutsideBodies(command)));
}

function scriptSegments(words: readonly string[]): OpenSegment[] {
  const script = scriptOf(words);
  return script === undefined ? [] : heavySegments(script, true);
}

export async function heavyRunFindings(
  command: string,
  ctx: GuardContext,
  judge: (command: string, ctx: GuardContext) => Promise<Verdict>,
): Promise<Finding[]> {
  const found: Finding[] = [];
  for (const { words, open } of heavyScanSegments(command)) {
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
