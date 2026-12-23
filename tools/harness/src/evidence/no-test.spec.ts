import { beforeEach, describe, expect, it, vi } from "vitest";
import { noTestLine, noTestOf, noTestsIn } from "./no-test.js";
import { inlineCode, plainText } from "./output.js";

vi.mock("./output.js", () => ({ inlineCode: vi.fn(), plainText: vi.fn() }));

const NONE_AFFECTED = "No affected test files found, exiting with code 0\n";
const NONE_FOUND = "No test files found, exiting with code 1\n";
const RAN = "      Tests  21 passed (21)\n";
const SPEC = "integration/hook/a.spec.ts";

const of = (command: string, output = "", code = 0) =>
  noTestOf({ command, code, output });

beforeEach(() => {
  vi.mocked(inlineCode).mockImplementation((text) => `<${text}>`);
  vi.mocked(plainText).mockImplementation((text) => text);
});

describe("noTestOf names the command that runs a spec test-related cannot run", () => {
  it("names each integration spec and one command that runs them in their package", () => {
    const specs = `tools/harness/${SPEC} tools/harness/integration/b.spec.ts`;
    const command = `mise run test-related ${specs}`;
    expect(of(command, NONE_AFFECTED)).toBe(
      `<${command}> ran no test of <tools/harness/${SPEC}>, <tools/harness/integration/b.spec.ts>, because test-related runs only unit specs. Run <npm --prefix tools/harness run test:integration -- ${SPEC} integration/b.spec.ts> instead.`,
    );
  });

  it.each([
    [`mise run test-related a.spec.ts tools/kore/${SPEC}`, RAN, 0],
    [`mise run test-related "tools/kore/${SPEC}"`, "lint failed\n", 1],
    [`node tools/kore/.husky/test-related.mjs tools/kore/${SPEC}`, "", 0],
    [`npm --prefix tools/kore run test:related -- ${SPEC}`, "", 0],
    [`CI=1 npm --prefix=tools/kore run test:related -- ${SPEC}`, "", 0],
  ])(
    "says so for %s, whatever ran beside it or failed",
    (command, out, code) => {
      expect(of(command, out, code)).toContain(
        `<npm --prefix tools/kore run test:integration -- ${SPEC}> instead.`,
      );
    },
  );

  it("leaves the package for the reader to fill when the command does not name it", () => {
    expect(of(`cd x && mise run test-related ${SPEC}`)).toContain(
      `<npm --prefix <package> run test:integration -- ${SPEC}>`,
    );
  });

  it("says a live spec runs only against a cluster", () => {
    expect(of("mise run test-related src/a.live.spec.ts", RAN)).toContain(
      "A live spec runs against a cluster, which evidence never reaches, so remove it from the command.",
    );
  });
});

describe("noTestOf says a command whose output shows that no test ran ran no test", () => {
  it.each([
    ["mise run test-related src/a.ts", "typecheck passed\n", 0],
    ["npm run integration", NONE_AFFECTED, 0],
    ["npx vitest run typo", NONE_FOUND, 1],
    ["npx vitest run -t typo", "      Tests  6 skipped (6)\n", 0],
    ["npm test", "No tests found\n", 0],
  ])("says so for %s", (command, output, code) => {
    expect(of(command, output, code)).toBe(
      `<${command}> ran no test. Name a spec that holds the test: <mise run test-related <path>> for a unit spec, <npm --prefix <package> run test:integration -- <path inside the package>> for an integration spec.`,
    );
  });

  it("reads the output without its color codes", () => {
    vi.mocked(plainText).mockReturnValue(NONE_FOUND);
    expect(of("npx vitest run x", "colored")).toContain("ran no test.");
    expect(plainText).toHaveBeenCalledWith("colored");
  });
});

describe("noTestOf says nothing about a run it cannot call empty", () => {
  it.each([
    ["mise run test-related a", `${NONE_AFFECTED}${RAN}`, 0],
    ["npx vitest run", "      Tests  1 passed | 4 skipped (5)\n", 0],
    ["mise run test-related a", "      Tests  1 expected fail (1)\n", 0],
    ["mise run test-related a.spec.ts", "      Tests  no tests\n", 1],
    ["git diff --stat", " a | 1 +\n", 0],
    ['grep -rn "mise run test-related" docs', "docs/a.md\n", 0],
    ["git diff", `+const a = "${NONE_FOUND}";\n`, 0],
  ])("accepts %s with output %j", (command, output, code) => {
    expect(of(command, output, code)).toBeUndefined();
  });
});

describe("noTestsIn gives each reason once", () => {
  it("drops the runs that ran tests, and names a command at head and merge base once", () => {
    const empty = { command: "npx vitest run x", code: 1, output: NONE_FOUND };
    const ran = { command: "npm test", code: 0, output: RAN };
    expect(noTestsIn([empty, ran, empty])).toEqual([noTestOf(empty)]);
  });
});

describe("noTestLine says whether the run only reports or fails", () => {
  it.each([
    [undefined, "Ran no test (report only): why"],
    [false, "Ran no test (report only): why"],
    [true, "This evidence run fails: why"],
  ])("with failing %s writes %s", (fails, line) => {
    expect(noTestLine("why", fails)).toBe(line);
  });
});
