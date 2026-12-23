import { describe, expect, it, vi } from "vitest";
import { noTestOf } from "./no-test.js";
import { missingCommandOf, testFilesOf, verdictOf } from "./proof.js";

vi.mock("./no-test.js", () => ({ noTestOf: vi.fn() }));

const run = (code: number, output: string) => ({
  command: "npx vitest run a.spec.ts",
  code,
  output,
});

describe("verdictOf says a named test that could not run at the merge base never proves the change", () => {
  it("says a command not found, exit 127, could not run, so it does not prove the change", () => {
    expect(
      verdictOf(run(127, "bash: line 2: vitest: command not found\n")),
    ).toBe("not-run");
  });

  it("says a command that cannot be executed, exit 126, could not run", () => {
    expect(
      verdictOf(run(126, "bash: line 2: ./bin/check: Permission denied\n")),
    ).toBe("not-run");
  });

  it("says a failure that prints command not found could not run, whatever its exit code", () => {
    expect(verdictOf(run(1, "sh: 1: vitest: command not found\n"))).toBe(
      "not-run",
    );
  });

  it("says a failure that also asserts on a value proves the change, even beside a command not found", () => {
    expect(
      verdictOf(
        run(
          1,
          "sh: 1: helper: command not found\n\nAssertionError: expected 1 to be 2\n",
        ),
      ),
    ).toBe("proves");
  });

  it("names the command that was not found, and the test's own command when none is named", () => {
    expect(
      missingCommandOf(run(127, "bash: line 2: vitest: command not found\n")),
    ).toBe("vitest");
    expect(missingCommandOf(run(126, "Permission denied\n"))).toBe(
      "npx vitest run a.spec.ts",
    );
  });
});

describe("testFilesOf keeps only the test files a change touches", () => {
  it("keeps spec and test files, whatever their extension, and drops the source beside them", () => {
    expect(
      testFilesOf([
        "src/cluster.ts",
        "src/cluster.spec.ts",
        "src/status.test.ts",
        "src/run.spec.mjs",
        "src/view.spec.tsx",
        "src/specs.ts",
        "src/spec.ts",
        "README.md",
      ]),
    ).toEqual([
      "src/cluster.spec.ts",
      "src/status.test.ts",
      "src/run.spec.mjs",
      "src/view.spec.tsx",
    ]);
  });

  it("keeps a Kotlin test file under a src/test directory", () => {
    expect(
      testFilesOf([
        "apps/flagger/src/test/kotlin/dev/kore/flagger/AdvanceTest.kt",
      ]),
    ).toEqual(["apps/flagger/src/test/kotlin/dev/kore/flagger/AdvanceTest.kt"]);
  });

  it("keeps a Kotlin file named Tests.kt or Spec.kt beside its source", () => {
    expect(
      testFilesOf([
        "apps/x/src/main/kotlin/FooTests.kt",
        "apps/x/src/main/kotlin/FooSpec.kt",
      ]),
    ).toEqual([
      "apps/x/src/main/kotlin/FooTests.kt",
      "apps/x/src/main/kotlin/FooSpec.kt",
    ]);
  });

  it("keeps a Kotlin file named Test.kt with no prefix", () => {
    expect(testFilesOf(["Test.kt"])).toEqual(["Test.kt"]);
  });

  it("keeps a Java or Python file under a src/test directory", () => {
    expect(
      testFilesOf([
        "src/test/java/a/Helper.java",
        "tools/x/src/test/helper.py",
      ]),
    ).toEqual(["src/test/java/a/Helper.java", "tools/x/src/test/helper.py"]);
  });

  it("drops a file under a src/testing directory, which is not a test directory", () => {
    expect(testFilesOf(["src/testing/a.kt"])).toEqual([]);
  });

  it("drops a Kotlin source file whose name does not end in Test, Tests or Spec", () => {
    expect(
      testFilesOf([
        "apps/flagger/src/main/kotlin/dev/kore/flagger/FlagService.kt",
      ]),
    ).toEqual([]);
  });
});

describe("verdictOf says what a named test proves at the merge base", () => {
  it("says a test that passes at the merge base does not prove the change, whatever its output", () => {
    expect(
      verdictOf(run(0, "Cannot find module 'x' (printed, not failed)")),
    ).toBe("passes");
  });

  it("says a failure only from a missing module is not enough to prove the change", () => {
    expect(
      verdictOf(
        run(
          1,
          "Error: Cannot find module '../src/evidence/proof.js' imported from proof.spec.ts",
        ),
      ),
    ).toBe("not-enough");
  });

  it("says a failure only from a missing import is not enough, for a bundler's wording too", () => {
    expect(
      verdictOf(
        run(
          1,
          "Failed to load url ./proof.js (resolved id: ./proof.js). Does the file exist?",
        ),
      ),
    ).toBe("not-enough");
    expect(
      verdictOf(
        run(
          1,
          "SyntaxError: The requested module './a.js' does not provide an export named 'b'",
        ),
      ),
    ).toBe("not-enough");
    expect(
      verdictOf(run(1, "ERR_MODULE_NOT_FOUND: Cannot find package 'zod'")),
    ).toBe("not-enough");
  });

  it("says a failure with an assertion proves the change, even beside a missing module", () => {
    expect(
      verdictOf(
        run(
          1,
          "Error: Cannot find module './other.js'\n\nAssertionError: expected 1 to be 2",
        ),
      ),
    ).toBe("proves");
  });

  it("says any other failure proves the change, so the judge reads the output", () => {
    expect(verdictOf(run(1, "TypeError: verdictOf is not a function"))).toBe(
      "proves",
    );
    expect(verdictOf(run(2, ""))).toBe("proves");
  });
});

describe("verdictOf says a named test that matched no test never proves the change", () => {
  it.each([0, 1])(
    "says a run that ran no test matched none, although it exits %i",
    (code) => {
      vi.mocked(noTestOf).mockReturnValueOnce("ran no test");
      expect(verdictOf(run(code, "lint failed\n"))).toBe("no-match");
    },
  );

  it("says a name that matches no test file never proves the change, whatever the exit code", () => {
    expect(
      verdictOf(
        run(1, "No test files found, exiting with code 1\n\nfilter: a"),
      ),
    ).toBe("no-match");
    expect(
      verdictOf(run(0, "No test files found, exiting with code 0\n")),
    ).toBe("no-match");
  });

  it("says a run whose every test was skipped matched no test, so it does not prove the change", () => {
    expect(
      verdictOf(
        run(0, " Test Files  1 skipped (1)\n      Tests  6 skipped (6)\n"),
      ),
    ).toBe("no-match");
  });

  it("keeps a failing test that proves the change, even beside skipped tests", () => {
    expect(
      verdictOf(
        run(
          1,
          "AssertionError: expected 1 to be 2\n\n Tests  1 failed | 5 skipped (6)\n",
        ),
      ),
    ).toBe("proves");
  });

  it("keeps a file that failed to load as not enough, though its summary shows no test ran", () => {
    expect(
      verdictOf(
        run(
          1,
          "Error: Cannot find module './new.js' imported from a.spec.ts\n\n Test Files  1 failed (1)\n      Tests  no tests\n",
        ),
      ),
    ).toBe("not-enough");
  });
});
