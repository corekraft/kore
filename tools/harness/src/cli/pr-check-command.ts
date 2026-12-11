import { authorCheck, JudgeError, type AuthorCheck } from "../judge/index.js";
import type { Ledger } from "../ledger/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";
import {
  checkedPrecheck,
  FAILED,
  failed,
  openJudgeLedger,
  prNumber,
  recordTracked,
  repoOf,
  reviewersOf,
} from "./judge-shared.js";
import { mockAudits } from "./pr-check-mocks.js";

const USAGE = "Run `harness pr check <pr> [--json] [--record]`.";

const IDEA = /^[\w.:/#@-]{1,128}$/;

function render(view: AuthorCheck): string {
  const pending =
    view.pending.length === 0
      ? ""
      : `pending, the judge waits on these: ${view.pending.join(", ")}\n`;
  const audits = (view.audits ?? [])
    .map(
      (a) =>
        `audit: ${a.item} ${a.file}${a.line === undefined ? "" : `:${a.line}`}: ${a.detail}; fix: ${a.fix}; reported, not sent back\n`,
    )
    .join("");
  if (view.failures.length === 0) {
    return view.pending.length === 0
      ? `PR #${view.pr}: ready for the judge\n${audits}`
      : `PR #${view.pr}: nothing for you to fix\n${pending}${audits}`;
  }
  const lines = view.failures
    .map(
      (f) =>
        `  ${f.category}: ${f.item}${f.detail === undefined ? "" : ` (${f.detail})`}\n`,
    )
    .join("");
  return `PR #${view.pr}: fix these, push, then run harness pr check once more\n${lines}${pending}${audits}`;
}

async function recordChecked(
  context: CommandContext,
  ledger: Ledger,
  idea: string | undefined,
  view: AuthorCheck,
): Promise<void> {
  const categories = [...new Set(view.failures.map((f) => f.category))];
  const event = await ledger.record({
    source: "github",
    kind: "pr.checked",
    occurredAt: context.deps.clock.now().toISOString(),
    number: view.pr,
    label: categories.length === 0 ? "none" : categories.join(","),
    ...(idea !== undefined && IDEA.test(idea) ? { idea } : {}),
  });
  if (!event.ok) {
    throw new JudgeError(
      `The check ran, but its ledger event was rejected: ${event.message} Fix the ledger, then rerun \`harness pr check ${view.pr}\`.`,
    );
  }
}

export async function prCheckRun(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  try {
    const pr = prNumber(context.operand, USAGE);
    const root = await deps.root();
    const repo = await repoOf(context);
    const report = await checkedPrecheck(
      context,
      root,
      repo,
      pr,
      await reviewersOf(context, repo),
    );
    const judged = authorCheck(report);
    const audits = [
      ...(judged.audits ?? []),
      ...(report.evidence ?? []),
      ...(await mockAudits(deps, root, report.head)),
    ];
    const view = audits.length === 0 ? judged : { ...judged, audits };
    const ledger = await openJudgeLedger(context);
    await recordChecked(context, ledger, report.idea, view);
    if (context.options["record"] === true) {
      await recordTracked(context, ledger, report);
    }
    deps.stdout(json ? `${JSON.stringify(view)}\n` : render(view));
    return view.ok ? 0 : FAILED;
  } catch (error) {
    return failed(context, error);
  }
}

const checkHelp: CommandHelp = {
  purpose:
    "Checks a pull request the way its writer must act on the judge's precheck: prints the failures the writer owns to fix and the pending items the judge waits on, and records one pr.checked event. It also warns, as an audit item that never fails the check, when the head has no kore/evidence status, when the status is on an earlier commit (with the verdict-carry flag on in the local overlay, only one that no clean merge of main carries to the head), when its digest does not match the body's Evidence section, or when the section leaves out a part its evidence profile requires, and names the pr evidence rerun. With the judge-evidence-valid flag on in the local overlay, it also warns evidence-unproven when the Proof part names tests and none fails at the merge base on an assertion. With the loop-merge-charter-guard flag on in the local overlay, a change to a charter file that lacks the owner's review is listed as pending as charter-review, with the file and the owner's step, once the judge-charter-review rule is in enforce. With the unit-spec-mock-lint flag on in the local overlay, it also fetches origin/main and the PR head, and warns unit-spec-mock on each unit spec violation that the PR head has and its merge base with origin/main does not, in the specs it changes and in the specs beside the sources it changes.",
  when: "After a push to a PR you opened, once its checks have run, to see which failures are yours to fix.",
  whenNot:
    "When you only need the CI state: use pr checks. This check never sends a change back.",
  flags: {
    record:
      "Also appends a guard.audit or guard.pass for each judge-charter-review and judge-loop-challenge result this check reads, and in enforce a guard.pass for judge-upstream-gate when the gate passes the pattern; the records the audit window counts. Without it the check appends only its pr.checked event.",
  },
  operand: "The pull request number, such as 746.",
  examples: [
    {
      command: "harness pr check 746",
      shows:
        "either that the PR is ready for the judge, that nothing is for the writer while CI or review is pending, or the failures to fix with their categories",
    },
    {
      command: "harness pr check 746 --json",
      shows:
        "the same result as one object, with the failures and the pending items",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "no failure the writer owns remains; pending CI or review is listed, not failed",
    },
    {
      code: 1,
      meaning:
        "a failure the writer owns remains, or the check could not run: no PR number, a gh read failed, or the ledger event was rejected",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "appends one pr.checked event to the shared ledger naming the failure categories, or none; with --record, also a guard.audit or guard.pass for each judge-charter-review and judge-loop-challenge result it checked, and in enforce a guard.pass for judge-upstream-gate when the gate passes the pattern. It never records a send-back and changes nothing on the PR. With unit-spec-mock-lint on it also fetches from origin and writes, then removes, temporary copies of the tools tree",
  },
  seeAlso: ["pr checks", "pr open", "judge precheck"],
};

export const prCheckCommand: Command = {
  summary:
    "Shows the failures a pull request's writer must fix, and what the judge still waits on.",
  operand: "pr",
  options: { record: "boolean" },
  help: checkHelp,
  run: prCheckRun,
};
