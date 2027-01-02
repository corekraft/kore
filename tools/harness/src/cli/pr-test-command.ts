import { runRelatedTests, type RelatedRun } from "../attached-results/index.js";
import type { Command, CommandContext, CommandHelp } from "../runtime/index.js";

const OUTPUT_SHOWN = 2000;
const DEFAULT_BASE = "main";

const testHelp: CommandHelp = {
  purpose:
    "Runs the unit tests of the changed source and spec files of this branch through mise run test-related, and writes one attached result for the HEAD commit. The result names the commit, the command, the test counts and the end code. It is passed only when the run ends with code 0, at least one test passed and none failed.",
  when: "Before a push, when the branch changes a source or spec file under tools/harness/src, tools/harness/tests or tools/kore/src. A branch that also changes a live, integration or docker spec, or any other path, is refused.",
  whenNot:
    "When you need the checks of a pull request on GitHub; use pr checks.",
  flags: {
    base: "The branch that the change is compared with, as origin/<base>. Without it, the base is main.",
  },
  examples: [
    {
      command: "harness pr test",
      shows:
        "Attached result passed for the HEAD commit, with the counts and the record path; exit 0",
    },
    {
      command: "harness pr test --json",
      shows:
        "the result as one JSON object with the record path; a failed run also carries its output, and a run that passed no test carries a hint; exit 1 when a test failed",
    },
  ],
  exits: [
    { code: 0, meaning: "the run passed and the record says passed" },
    {
      code: 1,
      meaning:
        "the run failed, or no unit file changed, or git could not read the branch; a failed run still writes its record with the result failed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "runs the unit tests of the changed files and writes one record under .kore/report/attached-result-<commit>.json",
  },
  seeAlso: ["pr check", "pr checks"],
};

function baseOf(context: CommandContext): string {
  const base = context.options["base"];
  return typeof base === "string" ? base : DEFAULT_BASE;
}

const NO_TEST_HINT =
  "No test ran for the changed files, so the run proves nothing. Add or change a spec for each changed source file, commit it, then run `harness pr test` again.\n";

function noTestRan(run: RelatedRun): boolean {
  return run.endCode === 0 && run.counts.passed === 0;
}

function textOf(run: RelatedRun): string {
  const { passed, failed, skipped } = run.counts;
  const summary = `Attached result ${run.result} for ${run.commit}: ${passed} passed, ${failed} failed, ${skipped} skipped. Record: ${run.record}\n`;
  if (noTestRan(run)) {
    return `${summary}${NO_TEST_HINT}`;
  }
  return run.result === "passed"
    ? summary
    : `${summary}Output of the run, the last ${OUTPUT_SHOWN} characters:\n${run.output.slice(-OUTPUT_SHOWN)}\n`;
}

export const prTestCommand: Command = {
  summary:
    "run the related tests of this branch and write the result for its commit",
  options: { base: "string" },
  help: testHelp,
  async run(context) {
    const { json, deps } = context;
    const run = await runRelatedTests(
      {
        runner: deps.runner,
        fs: deps.fs,
        root: await deps.root(),
        env: deps.env,
      },
      baseOf(context),
    );
    if (json) {
      const hint = noTestRan(run) ? NO_TEST_HINT : undefined;
      const output = run.result === "passed" ? undefined : run.output;
      deps.stdout(`${JSON.stringify({ ...run, output, hint })}\n`);
    } else {
      deps.stdout(textOf(run));
    }
    return run.result === "passed" ? 0 : 1;
  },
};
