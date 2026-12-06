import {
  auditDeclaration,
  JudgeError,
  NONE,
  parseDeclaration,
  patternNoneOn,
  type Report,
} from "../judge/index.js";
import {
  bundleMainRoot,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { openJudgeLedger } from "./judge-shared.js";

const declarationHelp: CommandHelp = {
  purpose:
    "Audits a PR body read from stdin: it must declare exactly one valid Safety pattern line, naming one of the five patterns, and that line must be the last line of the body. A body declaring none also needs exactly one Reason line, and none is accepted only while the judge-pattern-none flag is on in the local overlay of the main checkout. CI's audit job pipes each PR body through it.",
  when: "When a PR body is written or edited, before the PR is opened, to see whether its declaration will pass the precheck.",
  whenNot:
    "When you need the verdict on the whole PR, use judge precheck. This reads only the body it is given, never GitHub.",
  flags: {},
  examples: [
    {
      command: "harness judge declaration",
      shows:
        "PR body declaration: ok when the body on stdin ends with one valid Safety pattern line, else the reason and its fix",
    },
  ],
  exits: [
    { code: 0, meaning: "the body's declaration is valid" },
    {
      code: 1,
      meaning:
        "the declaration is missing, repeated, blank, not a known pattern, or not the last line; stderr names the fix",
    },
    {
      code: 2,
      meaning:
        "a usage error: a flag the command does not declare, or an operand it does not take",
    },
  ],
  effects: {
    kind: "read-only",
    detail:
      "reads stdin, the local overlay's judge-pattern-none flag when the body declares none, and prints one line; no GitHub call and no write",
  },
  seeAlso: ["judge precheck", "pr open"],
};

async function noneOnFor(
  { deps }: CommandContext,
  body: string,
): Promise<boolean> {
  const declared = parseDeclaration(body);
  return declared.ok && declared.pattern === NONE
    ? patternNoneOn(deps.fs, await bundleMainRoot(deps))
    : false;
}

const declaration: Command = {
  summary:
    "audit a PR body on stdin for one valid Safety pattern line, as its last line",
  help: declarationHelp,
  run: async (context) => {
    const body = await context.deps.stdin();
    const result = auditDeclaration(body, await noneOnFor(context, body));
    if (result.ok) {
      context.deps.stdout("PR body declaration: ok\n");
      return 0;
    }
    context.deps.stderr(`PR body declaration: ${result.reason}\n`);
    return 1;
  },
};

export async function recordDeclaration(
  context: CommandContext,
  report: Report,
  app = false,
): Promise<void> {
  const labels = report.friction ?? [];
  if (app || labels.length === 0) {
    return;
  }
  const ledger = await openJudgeLedger(context);
  const { events } = await ledger.list({ kind: "declaration.audited" });
  for (const label of labels) {
    if (events.some((e) => e.number === report.pr && e.label === label)) {
      continue;
    }
    const event = await ledger.record({
      source: "github",
      kind: "declaration.audited",
      occurredAt: context.deps.clock.now().toISOString(),
      number: report.pr,
      label,
    });
    if (!event.ok) {
      throw new JudgeError(
        `The precheck ran, but its declaration event was rejected: ${event.message} Fix the ledger, then rerun \`harness judge precheck ${report.pr}\`.`,
      );
    }
  }
}

export const declarationCommands: Record<string, Command> = { declaration };
