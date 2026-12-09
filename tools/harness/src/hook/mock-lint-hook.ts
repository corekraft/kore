import type { CommandHelp } from "../runtime/index.js";
import { hookCommand } from "./io.js";
import { mockFindings, mockLintOn, type MockFinding } from "./mock-lint.js";

const annotation = (text: string): string =>
  text.replaceAll("%", "%25").replaceAll("\n", "%0A");

function line(finding: MockFinding, annotate: boolean): string {
  const { file, line: at, key, detail } = finding;
  const message = `unit-spec-mock (audit): ${annotate ? "" : `${file}:${at}: `}${key}: ${detail}`;
  return annotate
    ? `::warning file=${file},line=${at}::${annotation(message)}\n`
    : `${message}\n`;
}

const mockLintHelp: CommandHelp = {
  purpose:
    "Warns on each unit spec that leaves a dependency with behaviour real ([Unit tests mock everything outside the unit](../../docs/decisions/0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md)). It acts only while the unit-spec-mock-lint flag is on in the local overlay; with it off it reads no commit and prints nothing. It runs the kore/unit-spec-mock lint rule over each unit spec the range changes, and over the spec beside each changed source, once at the head and once at the merge base, and warns only on the violations the merge base did not have. It audits: a violation never changes the exit code.",
  when: "CI check runs it on each pull request; run it by hand before opening one, to see what your specs would be warned about.",
  whenNot: "To see every violation in a package, run oxlint with the rule.",
  flags: {
    base: "The commit or ref to compare with; its merge base with --head is the baseline. Required.",
    head: "The commit to lint. Required.",
    strict: "Makes a run that cannot lint exit 1 instead of failing open.",
  },
  examples: [
    {
      command: "harness hook unit-spec-mocks --base origin/main --head HEAD",
      shows:
        "one line per new violation with its file, line, kind and fix, and exit 0; nothing while the flag is off",
    },
    {
      command: "harness hook unit-spec-mocks --head HEAD",
      shows: "exit 1 with a usage line, since --base is missing",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the audit ran, with or without warnings, or the flag is off, or the audit could not run and stderr says why",
    },
    {
      code: 1,
      meaning:
        "--base or --head is missing, or, with --strict, the audit could not run",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "with the flag on, fetches the head commit when the checkout lacks it, writes copies of the tools tree to a temporary directory and removes them; it changes nothing in the checkout",
  },
  seeAlso: ["hook unit-specs", "pr check"],
};

export const mockLintHook = hookCommand(
  "unit-spec-mocks",
  "warn on a unit spec that newly leaves a behaving dependency real",
  async ({ deps, options }) => {
    const { base, head } = options;
    if (typeof base !== "string" || typeof head !== "string") {
      return {
        code: 1,
        stderr: "unit-spec-mocks: pass --base <sha> --head <sha>\n",
      };
    }
    const root = await deps.root();
    if (!(await mockLintOn(deps.fs, root))) {
      return { code: 0 };
    }
    const findings = await mockFindings(deps, root, { base, head });
    const annotate = deps.env["GITHUB_ACTIONS"] === "true";
    return {
      code: 0,
      stdout: findings.map((f) => line(f, annotate)).join(""),
    };
  },
  {
    flags: { base: "string", head: "string" },
    payload: false,
    help: mockLintHelp,
  },
);
