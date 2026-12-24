import { GuardrailError, GuardrailPromote } from "../guardrail/index.js";
import { IdeaError } from "../idea/index.js";
import { JudgeError, localFlagOn } from "../judge/index.js";
import {
  bundleMainRoot,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { repoOf } from "./judge-shared.js";
import { MARKER_AUTHORS_HELP } from "./marker-author-reads.js";
import {
  promotePorts,
  readScan,
  refuseUnderOwnerStop,
} from "./guardrail-promote-ports.js";
import { openLedger } from "./ledger-commands.js";

const FAILED = 1;
const USAGE = 2;
const FORM =
  "harness guardrail promote <rule> --idea <number> --scan <retro-scan.json> --false-positives <n> [--ledger]";

function flag(options: CommandContext["options"], key: string) {
  const value = options[key];
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function fail({ json, deps }: CommandContext, message: string, code = FAILED) {
  deps.stderr(
    json ? `${JSON.stringify({ error: message })}\n` : `${message}\n`,
  );
  return code;
}

async function requireFlagOn(context: CommandContext): Promise<void> {
  const main = await bundleMainRoot(context.deps);
  if (main === undefined) {
    throw new GuardrailError(
      "Cannot find the main checkout from the harness bundle's location, so the loop-self-change flag cannot be read. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  if (!(await localFlagOn(context.deps.fs, main, "loop-self-change"))) {
    throw new GuardrailError(
      "The loop-self-change flag is off in the local overlay, so the loop moves no guardrail. Ask the owner instead, through `harness guardrail request`.",
    );
  }
}

async function promoteMode(context: CommandContext): Promise<number> {
  const { deps, json, options, operand } = context;
  const missing = [
    operand === undefined ? "<rule>" : undefined,
    ...["idea", "scan", "false-positives"].map((key) =>
      flag(options, key) === undefined ? `--${key}` : undefined,
    ),
  ].filter((name) => name !== undefined);
  if (missing.length > 0) {
    return fail(
      context,
      `Missing ${missing.join(", ")}; run \`${FORM}\`.`,
      USAGE,
    );
  }
  const falsePositives = Number(flag(options, "false-positives"));
  if (!Number.isSafeInteger(falsePositives) || falsePositives < 0) {
    return fail(
      context,
      "--false-positives must be a whole number of zero or more.",
      USAGE,
    );
  }
  await requireFlagOn(context);
  const repo = await repoOf(context);
  await refuseUnderOwnerStop(context, repo);
  const opened = await openLedger(context);
  if ("error" in opened) {
    return fail(context, opened.error);
  }
  const done = await new GuardrailPromote({
    ...(await promotePorts(context, {
      repo,
      ledger: opened.ledger,
      idea: flag(options, "idea") ?? "",
    })),
  }).promote({
    rule: operand ?? "",
    scan: await readScan(context, flag(options, "scan") ?? ""),
    falsePositives,
  });
  if (json) {
    deps.stdout(`${JSON.stringify(done)}\n`);
  }
  if (!done.promoted) {
    deps.stderr(`${done.reason}\n`);
    return FAILED;
  }
  if (!json) {
    deps.stdout(
      `${done.rule} is now in enforce mode, on a clean audit window (idea ${done.idea}).\n`,
    );
  }
  return 0;
}

const promoteHelp: CommandHelp = {
  purpose:
    "Moves a guardrail from audit to enforce with no owner step when its audit window is clean: at least five warnings in the retro-scan report, every one heeded, and no false positive (ADR 0215). It can move nothing else: never enforce to audit, never a removal. It rewrites the rule in .claude/guardrails.yaml, regenerates the settings deny list for a deny rule, records a guardrail.activated event and comments the figures on the idea's issue. It works only while the loop-self-change flag is on in the main checkout's local overlay and, while loop-owner-stop is on there, the owner's hold all does not stand. " +
    MARKER_AUTHORS_HELP +
    " A local overlay that cannot be read, or a repo root that cannot be found, refuses with the flag on or off.",
  when: "When a retro-scan shows an audit guardrail with a clean window and the loop is to enforce it; land the changed inventory in a pull request.",
  whenNot:
    "To loosen or remove a guardrail, or to enforce one whose window is not clean: use guardrail request, then guardrail activate on the owner's approval.",
  flags: {
    idea: "The number of the idea the change belongs to; it must have an issue.",
    scan: "The retro-scan report, as JSON, from harness hook retro-scan --strict, read relative to the working directory.",
    "false-positives":
      "How many of the rule's warnings the retro judged to hit legitimate work: a whole number, zero or more. Any above zero keeps the rule in audit.",
    ledger:
      "The ledger file the change is recorded in, relative to the working directory; by default the shared ledger of the main checkout.",
  },
  operand:
    "The audit guardrail to enforce, as named in .claude/guardrails.yaml.",
  examples: [
    {
      command:
        "harness guardrail promote bare-glob --idea 1500 --scan retro-scan.json --false-positives 0",
      shows:
        "with a clean window, the rule in enforce mode, the event recorded and the figures on the idea's issue",
    },
    {
      command:
        "harness guardrail promote bare-glob --idea 1500 --scan retro-scan.json --false-positives 1",
      shows: "why the window is not clean; the rule stays in audit and exit 1",
    },
  ],
  exits: [
    { code: 0, meaning: "the rule is now in enforce mode" },
    {
      code: 1,
      meaning:
        "nothing moved: the flag is off, the owner's hold all stands, the window is not clean, the rule is unknown or not in audit, the idea has no issue, or the scan or a gh read failed; also a comment, ledger event or file write that failed part way, which a rerun of the same command finishes. With marker-known-authors on, a missing ownerLogin, or a comment whose author cannot be read, refuses the same way with the reason on stderr",
    },
    {
      code: 2,
      meaning:
        "the rule, --idea, --scan or --false-positives is missing or not valid",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "on a clean window, rewrites the rule's line in .claude/guardrails.yaml, regenerates .claude/settings.json for a deny rule, appends a guardrail.activated event and posts one comment on the idea's issue; otherwise changes nothing",
  },
  seeAlso: ["guardrail request", "guardrail status", "hook retro-scan"],
};

export const promote: Command = {
  help: promoteHelp,
  summary:
    "move an audit guardrail with a clean window to enforce, behind loop-self-change",
  operand: "rule",
  options: {
    idea: "string",
    scan: "string",
    "false-positives": "string",
    ledger: "string",
  },
  async run(context) {
    try {
      return await promoteMode(context);
    } catch (error) {
      if (
        error instanceof GuardrailError ||
        error instanceof IdeaError ||
        error instanceof JudgeError
      ) {
        return fail(context, error.message);
      }
      throw error;
    }
  },
};
