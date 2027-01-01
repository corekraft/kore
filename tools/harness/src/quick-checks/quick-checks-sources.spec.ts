import { describe, expect, it, vi } from "vitest";
import { runQuickChecks } from "./quick-checks.js";
import { contextWith, VALID_BODY } from "./quick-checks-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

function testRelatedCalls(run: ReturnType<typeof contextWith>["run"]) {
  return run.mock.calls
    .filter(
      ([command, args]) =>
        command === "mise" && args[0] === "run" && args[1] === "test-related",
    )
    .map(([, args]) => args.slice(2));
}

describe("quick checks run the related tests of the changed source files", () => {
  it("passes a changed harness src source file to mise run test-related", async () => {
    const source = "tools/harness/src/cli/example.ts";
    const { context, run } = contextWith([source], {});
    await runQuickChecks(context, VALID_BODY);
    expect(testRelatedCalls(run)).toEqual([[source]]);
  });

  it("passes a changed harness tests source file to mise run test-related", async () => {
    const source = "tools/harness/tests/fixture.ts";
    const { context, run } = contextWith([source], {});
    await runQuickChecks(context, VALID_BODY);
    expect(testRelatedCalls(run)).toEqual([[source]]);
  });

  it("passes a changed kore src source file to mise run test-related", async () => {
    const source = "tools/kore/src/cli/example.ts";
    const { context, run } = contextWith([source], {});
    await runQuickChecks(context, VALID_BODY);
    expect(testRelatedCalls(run)).toEqual([[source]]);
  });

  it("passes the changed spec and source files together, in the changed order", async () => {
    const source = "tools/kore/src/cli/example.ts";
    const spec = "tools/kore/src/cli/example.spec.ts";
    const { context, run } = contextWith([source, spec], {});
    await runQuickChecks(context, VALID_BODY);
    expect(testRelatedCalls(run)).toEqual([[source, spec]]);
  });

  it("leaves live specs and integration specs out while passing the changed source file", async () => {
    const source = "tools/kore/src/cli/example.ts";
    const live = "tools/kore/src/cli/example.live.spec.ts";
    const integration = "tools/harness/src/integration/example.spec.ts";
    const { context, run } = contextWith([live, source, integration], {});
    await runQuickChecks(context, VALID_BODY);
    expect(testRelatedCalls(run)).toEqual([[source]]);
  });
});
