import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  Holding,
  HoldingBuild,
  HoldingError,
  type Built,
  type Checked,
} from "../holding/index.js";
import {
  mainRoot,
  withoutGitEnv,
  type Command,
  type CommandContext,
  type CommandHelp,
} from "../runtime/index.js";

const FAILED = 1;
const USAGE = 2;

function refuse(
  { json, deps }: CommandContext,
  message: string,
  code: number,
): number {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

async function titleOf(
  { deps }: CommandContext,
  root: string,
  ticket: number,
): Promise<string> {
  const args = `issue view ${ticket} --repo corekraft/kore --json title --jq .title`;
  const done = await deps.runner.run("gh", args.split(" "), { cwd: root });
  if (done.code !== 0) {
    throw new HoldingError(
      `\`gh issue view ${ticket}\` failed: ${done.stderr.trim()}. Check that ${ticket} is an issue of corekraft/kore, then run this again.`,
    );
  }
  return done.stdout.trim();
}

function report(checked: Checked, built: Built): string {
  const made = `Commit ${built.commit} is on the branch ${built.branch} in ${built.worktree}, built on ${checked.base}`;
  return built.mergeProblem === undefined
    ? `${made}, with main merged.\n`
    : `${made}. But main did not merge: ${built.mergeProblem}\nResolve it and commit it in ${built.worktree}.\n`;
}

async function moved(
  context: CommandContext,
  root: string,
  checked: Checked,
  build: HoldingBuild,
): Promise<number> {
  const { deps, json, options } = context;
  const { commit: holdingCommit, ticket, base } = checked;
  const print = (fields: object, text: string): void =>
    deps.stdout(
      json
        ? `${JSON.stringify({ holdingCommit, ticket, base, ...fields })}\n`
        : text,
    );
  if (options["commit"] !== true) {
    const diff = await build.diff(checked);
    print(
      { diff },
      `${diff}No commit was made. Read the diff, then run \`harness holding apply ${holdingCommit} --commit\`.\n`,
    );
    return 0;
  }
  const title = await titleOf(context, root, ticket);
  const worktree = join(
    (await mainRoot(deps)) ?? root,
    ".claude/worktrees",
    `holding-ticket-${ticket}`,
  );
  const built = await build.commit(checked, title, worktree);
  print(built, report(checked, built));
  return built.mergeProblem === undefined ? 0 : FAILED;
}

async function applied(
  context: CommandContext,
  operand: string,
): Promise<number> {
  const { deps } = context;
  const root = await deps.root();
  const checked = await new Holding(deps.runner, root).check(operand);
  const scratch = await mkdtemp(join(tmpdir(), "holding-index-"));
  try {
    const env = withoutGitEnv(deps.env);
    const index = join(scratch, "index");
    const build = new HoldingBuild(deps.runner, root, env, index);
    return await moved(context, root, checked, build);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

const applyHelp: CommandHelp = {
  purpose:
    "Moves a holding commit of corekraft/agent-runtime-holding, which holds the result of a sandbox ticket, to a branch of corekraft/kore. It checks each file against manifest.json of that commit, then builds the commit on exactly the base that the manifest names. It only writes files and commits, with hooks off. It installs nothing and runs nothing.",
  when: "After the reader accepted a holding commit: run it from the main checkout without --commit and read the diff, then run it again with --commit.",
  whenNot:
    "Without a verdict of the reader that names the holding commit. Never build that commit by hand.",
  flags: {
    commit:
      "Builds the commit on the branch holding/ticket-<n> in a new worktree, then merges main. A rerun after a stop continues from that commit.",
  },
  operand:
    "The holding commit that the verdict of the reader names, as 40 hex characters.",
  examples: [
    {
      command: "harness holding apply 0123456789012345678901234567890123456789",
      shows: "the diff of the holding commit against its base; no commit",
    },
    {
      command:
        "harness holding apply 0123456789012345678901234567890123456789 --commit",
      shows: "the new commit, its branch and its worktree",
    },
  ],
  exits: [
    { code: 0, meaning: "the diff is shown, or the commit has main merged" },
    {
      code: 1,
      meaning:
        "the holding commit is refused, a command failed, or main did not merge; the message says what to do",
    },
    { code: 2, meaning: "a usage error: no holding commit is named" },
  ],
  effects: {
    kind: "mutates",
    detail:
      "fetches the holding commit and main; with --commit adds a branch and a worktree; pushes nothing",
  },
  seeAlso: ["pr open"],
};

const apply: Command = {
  summary:
    "check a holding commit of a sandbox ticket and build it on its base in a new worktree",
  operand: "holding-commit",
  options: { commit: "boolean" },
  help: applyHelp,
  async run(context) {
    if (context.operand === undefined || context.operand === "") {
      return refuse(
        context,
        "Name the holding commit that the verdict names: `harness holding apply <holding-commit>`.",
        USAGE,
      );
    }
    try {
      return await applied(context, context.operand);
    } catch (error) {
      if (!(error instanceof HoldingError)) {
        throw error;
      }
      return refuse(context, error.message, FAILED);
    }
  },
};

export const holdingCommands: Record<string, Command> = { apply };
