import { JudgeError } from "../judge/index.js";
import { runQuickChecks } from "../quick-checks/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import { failed } from "./judge-shared.js";
import { quickChecksFlagOn } from "./pr-open-quick-checks.js";

const NO_PR = "no pull requests found for branch";
const RERUN = "harness pr quick-checks";

function headOf(context: CommandContext): string | undefined {
  const head = context.options["head"];
  return typeof head === "string" && head !== "" ? head : undefined;
}

function rerunOf(head: string | undefined): string {
  return head === undefined
    ? "`harness pr quick-checks`"
    : `\`harness pr quick-checks --head ${head}\``;
}

interface View {
  body: string;
  state: string;
}

function parsedJson(stdout: string): unknown {
  try {
    return JSON.parse(stdout);
  } catch {
    return undefined;
  }
}

function isView(value: unknown): value is View {
  return (
    typeof value === "object" &&
    value !== null &&
    "body" in value &&
    typeof value.body === "string" &&
    "state" in value &&
    typeof value.state === "string"
  );
}

async function openPrBody(
  context: CommandContext,
): Promise<string | undefined> {
  const { deps } = context;
  const head = headOf(context);
  const args =
    head === undefined
      ? ["pr", "view", "--json", "body,state"]
      : ["pr", "view", head, "--json", "body,state"];
  const whose =
    head === undefined ? "the current branch" : `branch \`${head}\``;
  const done = await deps.runner.run("gh", args, {
    cwd: await deps.root(),
  });
  if (done.code !== 0) {
    if (done.stderr.includes(NO_PR)) {
      return undefined;
    }
    throw new JudgeError(
      `gh pr view failed for ${whose}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun ${rerunOf(head)}.`,
    );
  }
  const view = parsedJson(done.stdout);
  if (!isView(view)) {
    throw new JudgeError(
      `gh returned unreadable output for ${whose}'s pull request. Check \`gh auth status\`, then rerun ${rerunOf(head)}.`,
    );
  }
  return view.state === "OPEN" ? view.body : undefined;
}

export async function prQuickChecksRun(
  context: CommandContext,
): Promise<number> {
  try {
    if (!(await quickChecksFlagOn(context, "pr quick-checks"))) {
      return 0;
    }
    const body = await openPrBody(context);
    if (body === undefined) {
      return 0;
    }
    await runQuickChecks(context, body, RERUN);
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

const quickChecksHelp: CommandHelp = {
  purpose:
    "Runs the quick checks of the open pull request of the current branch, or of the branch --head names: its body declaration, the format of each changed file, the README Commands check, the conflict with origin/<base> and the related unit tests, so a later push is refused with the repair before it reaches CI.",
  when: "In the pre-push hook before each later push to an open pull request, once for each pushed branch, or by hand to run the same checks pr open ran.",
  whenNot:
    "Before the pull request is open: pr open runs the quick checks first. To read a pull request's check runs after a push: use pr checks.",
  flags: {
    head: "The branch whose open pull request to check, in the checkout that holds that branch. Without it, the current branch.",
  },
  examples: [
    {
      command: "harness pr quick-checks",
      shows:
        "the quick checks run on the open pull request of the current branch; a failed check names its repair and exits 1",
    },
    {
      command: "harness pr quick-checks --head other-branch",
      shows:
        "the quick checks run on the open pull request of other-branch in the checkout that holds it",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the quick checks passed, the pr-open-quick-checks flag is off, or the branch has no open pull request; with the flag off it reads no pull request",
    },
    {
      code: 1,
      meaning:
        "a quick check failed and stderr names its repair, or gh pr view failed or returned unreadable output: check `gh auth status` and rerun `harness pr quick-checks`",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "reads the open pull request's body and state of the current branch, or of the branch --head names, through one read-only gh pr view call, then runs the same quick checks pr open runs: it fetches origin/<base> alone, which updates its remote-tracking ref, runs the format check, the README Commands check, the branch check and the related unit tests of the changed unit specs; with --head the checks run in the checkout that holds the named branch; changes no file in the checkout, opens nothing and posts nothing on GitHub. With the pr-open-quick-checks flag off it reads no pull request and runs no check",
  },
  seeAlso: ["pr open", "pr check", "pr checks"],
};

export const prQuickChecksCommand: Command = {
  summary:
    "Runs the quick checks of the open pull request of the current branch or a named branch before a later push.",
  options: { head: "string" },
  help: quickChecksHelp,
  run: prQuickChecksRun,
};
