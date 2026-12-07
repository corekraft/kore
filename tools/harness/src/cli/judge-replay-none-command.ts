import {
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import {
  JudgeError,
  parseLabels,
  REPLAY_COMMAND,
  bundledRuleSources,
  REPLAY_WINDOW,
  runNoneReplay,
  type NoneReplayRecord,
} from "../judge/index.js";
import { FAILED, failed } from "./judge-shared.js";
import { requireFreshBundle } from "./judge-freshness.js";
import { targetOf } from "./judge-target.js";
import { text } from "./flag-command-helpers.js";

function limitOf(options: CommandContext["options"]): number {
  const raw = text(options, "limit");
  if (raw === undefined) {
    return REPLAY_WINDOW;
  }
  const limit = Number(raw);
  if (!Number.isInteger(limit) || limit < 1) {
    throw new JudgeError(
      `--limit must be a positive whole number of merged pull requests, not "${raw}". Rerun with --limit ${REPLAY_WINDOW} or more.`,
    );
  }
  return limit;
}

async function labelsText(fs: CommandContext["deps"]["fs"], path: string) {
  return fs.readFile(path).catch((error: unknown) => {
    throw new JudgeError(
      `Cannot read the labels file ${path}: ${error instanceof Error ? error.message : String(error)}. Name a readable JSON file with --labels.`,
    );
  });
}

function summaryOf(record: NoneReplayRecord, path: string): string {
  return [
    `replay of judge-pattern-none: ${record.result}`,
    `scanned: ${record.scanned} merged pull requests`,
    `matches: ${record.matches.length === 0 ? "none" : record.matches.join(", ")}; read each with harness judge diff <pr>`,
    ...record.reasons.map((reason) => `reason: ${reason}`),
    `record: ${path}`,
    "",
  ].join("\n");
}

async function runReplay(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const root = await deps.root();
    const target = await targetOf(context);
    await requireFreshBundle(context, root, target.origin);
    const labelsPath = text(context.options, "labels");
    if (labelsPath === undefined) {
      throw new JudgeError(
        `Missing --labels. The first run passes a file holding {} to list the matches, which records fail or widen; then pass the challenger's labels, a JSON object that maps each match's pull request number to "fix" or "new-behaviour", as \`${REPLAY_COMMAND} --labels <file>\`.`,
      );
    }
    const labels = parseLabels(await labelsText(deps.fs, labelsPath));
    const { record, path } = await runNoneReplay(context, root, target.repo, {
      limit: limitOf(context.options),
      labels,
      generatedAt: deps.clock.now().toISOString(),
      bundled: bundledRuleSources(),
    });
    deps.stdout(json ? `${JSON.stringify(record)}\n` : summaryOf(record, path));
    return record.result === "pass" ? 0 : FAILED;
  } catch (error) {
    return failed(context, error);
  }
}

const replayHelp: CommandHelp = {
  purpose: `Replays the none rule over the last merged pull requests, as the decision "A change no pattern fits declares none, with one reason" (docs/decisions/0224-a-change-no-pattern-fits-declares-none-with-one-reason.md) requires: the built rule runs on each, every match takes the challenger's label, and the verdict is recorded in .kore/judge/none-replay.json. The verdict is pass when at least ${REPLAY_WINDOW} pull requests were read, at least 3 match, each match is labelled fix, and no match was undone by a revert; widen when the window or the match count falls short; fail otherwise. flag activate judge-pattern-none refuses until the recorded verdict is pass. The replay refuses when the checkout's none rule sources differ from the sources the built bundle was made from, so rebuild the bundle first.`,
  when: "After the amended decision changes the none rule, and before the judge-pattern-none flag is turned on in local: first with a labels file holding {} to list the matches, then once the challenger has read each match.",
  whenNot:
    "To check one pull request: use judge precheck. To turn the flag on: use flag activate, which reads the recorded verdict.",
  flags: {
    limit: `The number of merged pull requests to read, newest first. Defaults to ${REPLAY_WINDOW}, the window the decision names; a smaller number records a widen.`,
    labels: `A JSON file that maps each match's pull request number to "fix" or "new-behaviour", as the challenger reads it from the diff and the closed issue. The first run passes a file holding {}: it lists the matches in the record, and records fail or widen; the challenger then labels them and the run is repeated.`,
  },
  examples: [
    {
      command: `${REPLAY_COMMAND} --labels <file>`,
      shows: `the verdict over the last ${REPLAY_WINDOW} merged pull requests, recorded in .kore/judge/none-replay.json`,
    },
    {
      command: `${REPLAY_COMMAND} --labels <file> --limit 600 --json`,
      shows:
        "the widened verdict as one JSON object, after a widen recorded at the default window",
    },
  ],
  exits: [
    { code: 0, meaning: "the replay recorded pass" },
    {
      code: 1,
      meaning:
        "the replay recorded widen or fail, or was refused: no labels file, an unreadable label, or a GitHub read that failed",
    },
    { code: 2, meaning: "a usage error: a flag the command does not declare" },
  ],
  effects: {
    kind: "mutates",
    detail: `reads GitHub and the checkout, and writes .kore/judge/none-replay.json in the checkout; it changes no overlay and turns no flag on`,
  },
  seeAlso: ["judge precheck", "judge diff", "flag activate"],
};

const replayCommand: Command = {
  summary:
    "replay the none rule over the last merged pull requests and record the verdict",
  options: { limit: "string", labels: "string" },
  help: replayHelp,
  run: runReplay,
};

export const replayNoneCommands: Record<string, Command> = {
  "replay-none": replayCommand,
};
