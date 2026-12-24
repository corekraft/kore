import { replayNoneCommands } from "./judge-replay-none-command.js";
import {
  activationOn,
  auditDeclaration,
  JudgeError,
  movedDeclaration,
  NONE,
  parseDeclaration,
  patternNoneOn,
  stagedReleaseOn,
  type Report,
} from "../judge/index.js";
import {
  bundleMainRoot,
  readRepository,
  REPOSITORY_OPTIONS,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";
import { prDeclarationBlocksOn } from "./pr-declaration-blocks-flag.js";
import { failed, openJudgeLedger, prNumber } from "./judge-shared.js";

const DECLARATION_USAGE =
  "Run `harness judge declaration`, or `harness judge declaration <pr> --repo <owner/name>` to read one PR's body.";

const declarationHelp: CommandHelp = {
  purpose:
    "Audits a PR body: it must declare exactly one valid Safety pattern line, naming one of the five patterns, or staged-release while the judge-staged-release flag is on in the local overlay of the main checkout, and that line must be the last line of the body. It also refuses a `No flag:` line under a pattern other than expand-contract or branch-by-abstraction. A body declaring none also needs exactly one Reason line, and none is accepted only while the judge-pattern-none flag is on in the local overlay of the main checkout. A failed audit always names its reason on stderr; it exits 1 only while the pr-declaration-blocks flag is on in the local overlay, and exits 0 while it is off. With --move it prints the body with its Safety pattern line moved to the end, when that line is the only problem, and exits 1 naming the other problem otherwise. The body is read from stdin, or, with a PR number and --repo, from that PR's body in the named repository. CI's audit job pipes each PR body through it.",
  when: "When a PR body is written or edited, before the PR is opened, to see whether its declaration will pass the precheck; or, for another repository's PR, with its number and --repo. With --move, when the audit says the Safety pattern line is not the last line.",
  whenNot:
    "When you need the verdict on the whole PR, use judge precheck. This reads only the one body it is given, never the PR's diff or checks.",
  flags: {
    repo: "The owner/name of the repository whose PR body is audited, such as corekraft/undercurrent. It needs a PR number; without a PR number the body is read from stdin.",
    move: "Prints the body with its Safety pattern line moved to the end, instead of auditing it. It prints nothing on stdout and exits 1 when another problem remains, naming that problem on stderr.",
  },
  operand:
    "The pull request number whose body is read from --repo; without it the body comes from stdin.",
  examples: [
    {
      command: "harness judge declaration",
      shows:
        "PR body declaration: ok when the body on stdin ends with one valid Safety pattern line, else the reason and its fix",
    },
    {
      command: "harness judge declaration --move < body.md",
      shows:
        "the PR body on stdout with its Safety pattern line moved to the end, when that line is the only problem",
    },
    {
      command: "harness judge declaration 5 --repo corekraft/undercurrent",
      shows:
        "PR body declaration: ok when the body of PR 5 in corekraft/undercurrent ends with one valid Safety pattern line, else the reason and its fix",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the body's declaration is valid, or, without --move, it is invalid while the pr-declaration-blocks flag is off (stderr still names the fix); with --move, the body was moved and is printed on stdout",
    },
    {
      code: 1,
      meaning:
        "the declaration is missing, repeated, blank, not a known pattern, not the last line, or has a `No flag:` line under a pattern other than expand-contract or branch-by-abstraction, while the pr-declaration-blocks flag is on; the PR number or --repo is invalid; a PR number has no --repo; gh pr view fails; or gh's output is unreadable. With --move, the Safety pattern line cannot be moved, because another problem remains. stderr names the fix",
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
      "reads the body from stdin, or with a PR number and --repo reads that PR's body through gh pr view; reads the local overlay's judge-pattern-none flag when the body declares none; reads the local overlay's judge-staged-release flag in the main checkout; reads the local overlay's pr-declaration-blocks flag when the audit fails; prints one line, or with --move prints the moved body on stdout; no write and no ledger event",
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

async function bodyOf(context: CommandContext): Promise<string> {
  if (context.operand === undefined) {
    return context.deps.stdin();
  }
  const pr = prNumber(context.operand, DECLARATION_USAGE);
  const flag = readRepository(context.options);
  if (!flag.ok) {
    throw new JudgeError(flag.error);
  }
  if (flag.value === undefined) {
    throw new JudgeError(
      `A PR number reads that PR's body from its repository, so it needs --repo owner/name. ${DECLARATION_USAGE}`,
    );
  }
  const repo = flag.value;
  const root = await context.deps.root();
  const done = await context.deps.runner.run(
    "gh",
    ["pr", "view", String(pr), "--repo", repo, "--json", "body"],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh pr view failed for PR #${pr} in ${repo}: ${done.stderr.trim()}. Check \`gh auth status\` and the PR number, then rerun \`harness judge declaration ${pr} --repo ${repo}\`.`,
    );
  }
  const body = bodyFieldOf(done.stdout);
  if (body === undefined) {
    throw new JudgeError(
      `gh returned unreadable output for PR #${pr} in ${repo}. Rerun \`harness judge declaration ${pr} --repo ${repo}\`.`,
    );
  }
  return body;
}

function bodyFieldOf(stdout: string): string | undefined {
  let reply: { body?: unknown } | null;
  try {
    reply = JSON.parse(stdout) as { body?: unknown } | null;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
  const body = reply?.body;
  return typeof body === "string" ? body : undefined;
}

function moveRerunOf(context: CommandContext): string {
  const flag = readRepository(context.options);
  const repo = flag.ok ? flag.value : undefined;
  const target =
    context.operand === undefined || repo === undefined
      ? ""
      : ` ${context.operand} --repo ${repo}`;
  return `harness judge declaration${target} --move`;
}

const declaration: Command = {
  summary:
    "audit a PR body, read from stdin or with --repo from that PR, for one valid Safety pattern line, as its last line",
  operand: "pr",
  options: { ...REPOSITORY_OPTIONS, move: "boolean" },
  help: declarationHelp,
  run: async (context) => {
    try {
      const body = await bodyOf(context);
      const noneOn = await noneOnFor(context, body);
      const activation = await activationOn(
        context.deps.fs,
        await bundleMainRoot(context.deps),
      );
      const staged = await stagedReleaseOn(
        context.deps.fs,
        await bundleMainRoot(context.deps),
      );
      if (context.options["move"] === true) {
        const moved = movedDeclaration(body, noneOn, activation, staged);
        if (moved.ok) {
          context.deps.stdout(moved.body);
          return 0;
        }
        context.deps.stderr(
          `PR body declaration was not moved: ${moved.reason} Fix that problem, then rerun \`${moveRerunOf(context)}\`.\n`,
        );
        return 1;
      }
      const result = auditDeclaration(body, noneOn, activation, staged);
      if (result.ok) {
        context.deps.stdout("PR body declaration: ok\n");
        return 0;
      }
      context.deps.stderr(`PR body declaration: ${result.reason}\n`);
      return (await prDeclarationBlocksOn(context)) ? 1 : 0;
    } catch (error) {
      return failed(context, error);
    }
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

export const declarationCommands: Record<string, Command> = {
  declaration,
  ...replayNoneCommands,
};
