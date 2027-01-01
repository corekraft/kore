import { describe, expect, it, vi } from "vitest";
import { runQuickChecks } from "./quick-checks.js";
import { contextWith, VALID_BODY } from "./quick-checks-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

const KB_CHECK = [
  "mise",
  ["run", "kb-check", "--", "--strict"],
  { cwd: "/repo" },
];

describe("quick checks run the knowledge base check on every change", () => {
  it("runs the knowledge base check when docs changes", async () => {
    const { context, run } = contextWith(["docs/guide.md"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual(KB_CHECK);
  });

  it("runs the knowledge base check when skills changes", async () => {
    const { context, run } = contextWith(["skills/example/SKILL.md"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual(KB_CHECK);
  });

  it("runs the knowledge base check when .claude changes", async () => {
    const { context, run } = contextWith([".claude/rules/example.md"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual(KB_CHECK);
  });

  it("runs the knowledge base check when only tools changes", async () => {
    const { context, run } = contextWith(["tools/kore/src/cli/example.ts"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual(KB_CHECK);
  });

  it("runs the knowledge base check when only infra changes", async () => {
    const { context, run } = contextWith(["infra/catalog/flags.yaml"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual(KB_CHECK);
  });

  it("runs no knowledge base check when the changed file list is empty", async () => {
    const { context, run } = contextWith([], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).not.toContainEqual(KB_CHECK);
  });

  it("refuses a failed knowledge base check with its command, output and repair", async () => {
    const { context } = contextWith(["docs/guide.md"], {
      "mise run kb-check -- --strict": {
        code: 1,
        stdout: "kb-check: 1 finding\ndocs/guide.md: broken link",
        stderr: "",
      },
    });
    const refusal = await runQuickChecks(context, VALID_BODY).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).toContain(
      "`mise run kb-check -- --strict` failed, with this output: kb-check: 1 finding",
    );
    expect(refusal).toContain("docs/guide.md: broken link");
    expect(refusal).toContain("Fix the step that the output names");
    expect(refusal).toContain("`harness pr open`");
  });
});
