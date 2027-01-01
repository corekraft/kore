import { beforeEach, describe, expect, it, vi } from "vitest";
import { noTestLine, noTestOf } from "./no-test.js";
import { inlineCode, renderOutput } from "./output.js";
import { missingCommandOf } from "./proof.js";
import { renderSection } from "./section.js";

vi.mock("./no-test.js", () => ({ noTestLine: vi.fn(), noTestOf: vi.fn() }));

vi.mock("./output.js", () => ({
  inlineCode: vi.fn(),
  mermaid: vi.fn(),
  renderOutput: vi.fn(),
}));

vi.mock("./run-facts.js", () => ({ actionsRunOf: vi.fn() }));

vi.mock("./proof.js", () => ({
  missingCommandOf: vi.fn(),
}));

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE = "fedcba9876543210fedcba9876543210fedcba98";
const DIAGRAM =
  "### Diagram\n\nSkipped: this profile needs no diagram, and none was given (see [Every pull request carries evidence tied to its head commit](https://github.com/corekraft/kore/blob/main/docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)).\n\n";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(noTestLine).mockImplementation((why, fails) =>
    fails ? `fails: ${why}` : `Ran no test (report only): ${why}`,
  );
  vi.mocked(inlineCode).mockImplementation((text) => `<code ${text}>`);
  vi.mocked(renderOutput).mockImplementation((output) => `<output ${output}>`);
  vi.mocked(missingCommandOf).mockReturnValue("vitest");
});

describe("renderSection says a named test that could not run at the merge base does not prove the change", () => {
  it("names the command that was not found, and shows its output, in place of a proof", () => {
    expect(
      renderSection({
        head: HEAD,
        runs: [{ command: "npm test", code: 0, output: "ok\n" }],
        proof: {
          base: BASE,
          applied: [],
          runs: [
            {
              command: "npx vitest run a",
              code: 127,
              output: "bash: line 2: vitest: command not found\n",
              verdict: "not-run",
            },
          ],
        },
      }),
    ).toBe(
      `## Evidence\n\nHead: <code ${HEAD}>\n\n### Run\n\n<code npm test> exits 0\n\n<output ok\n>\n\n${DIAGRAM}### Proof\n\nNo test file changed, so each named test runs unchanged at the merge base <code ${BASE}>.\n\n<code npx vitest run a> could not run at the merge base: <code vitest> (exit 127). Its assertions never ran, so it does not prove the change.\n\n<output bash: line 2: vitest: command not found\n>\n`,
    );
  });
});

it("says under a run and a named test that ran no test which command ran none", () => {
  vi.mocked(noTestOf).mockReturnValue("`empty` ran no test.");
  const empty = { command: "empty", code: 0, output: "none\n" };
  const section = renderSection({
    head: HEAD,
    runs: [empty],
    proof: {
      base: BASE,
      applied: [],
      runs: [{ ...empty, verdict: "no-match" }],
    },
  });
  const why =
    "Ran no test (report only): `empty` ran no test.\n\n<output none\n>";
  expect(section).toContain(`<code empty> exits 0\n\n${why}`);
  expect(section).toContain(`so it does not prove the change.\n\n${why}`);
});

it("says the evidence run fails, in place of the report, when a run that ran no test fails it", () => {
  vi.mocked(noTestOf).mockReturnValue("`empty` ran no test.");
  const section = renderSection({
    head: HEAD,
    runs: [{ command: "empty", code: 0, output: "none\n" }],
    noTestFails: true,
  });
  expect(noTestLine).toHaveBeenCalledWith("`empty` ran no test.", true);
  expect(section).toContain(
    "<code empty> exits 0\n\nfails: `empty` ran no test.",
  );
});
