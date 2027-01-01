import { describe, expect, it, vi } from "vitest";
import { runQuickChecks } from "./quick-checks.js";
import { contextWith, VALID_BODY } from "./quick-checks-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

const HARNESS_CHECK = ["mise", ["run", "harness-check"], { cwd: "/repo" }];
const KORE_CHECK = [
  "npm",
  ["--prefix", "tools/kore", "run", "check"],
  { cwd: "/repo" },
];

describe("quick checks run the CI static checks of the changed package", () => {
  const KORE_HOOK = [
    ".claude/hooks/harness.sh",
    ["hook", "unit-specs", "--package", "tools/kore"],
    { cwd: "/repo" },
  ];
  const HARNESS_HOOK = [
    ".claude/hooks/harness.sh",
    ["hook", "unit-specs", "--package", "tools/harness"],
    { cwd: "/repo" },
  ];

  it("runs every tools static step when tools/kore changes, and no hook, policy or OpenTofu check", async () => {
    const file = "tools/kore/src/cli/example.ts";
    const { context, run } = contextWith([file], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual(KORE_CHECK);
    expect(run.mock.calls).toContainEqual(HARNESS_CHECK);
    expect(run.mock.calls).toContainEqual(KORE_HOOK);
    expect(run.mock.calls).toContainEqual(HARNESS_HOOK);
    expect(run.mock.calls).not.toContainEqual([
      ".claude/hooks/harness.sh",
      ["hook", "skill-links", "--strict"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).not.toContainEqual([
      "mise",
      ["run", "validate-tofu"],
      { cwd: "/repo" },
    ]);
  });

  it("runs every tools static step and the hook checks when tools/harness changes", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context, run } = contextWith([file], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual(KORE_CHECK);
    expect(run.mock.calls).toContainEqual(HARNESS_CHECK);
    expect(run.mock.calls).toContainEqual(KORE_HOOK);
    expect(run.mock.calls).toContainEqual(HARNESS_HOOK);
    expect(run.mock.calls).toContainEqual([
      ".claude/hooks/harness.sh",
      ["hook", "skill-links", "--strict"],
      { cwd: "/repo" },
    ]);
  });
});

describe("quick checks run the CI static checks of the changed paths", () => {
  it("runs the hook static checks when skills changes", async () => {
    const { context, run } = contextWith(["skills/example/SKILL.md"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      ".claude/hooks/harness.sh",
      ["hook", "skill-links", "--strict"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).toContainEqual([
      ".claude/hooks/harness.sh",
      ["hook", "workflow-permissions", "--strict"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).toContainEqual([
      ".claude/hooks/harness.sh",
      ["guardrail", "deny", "--check"],
      { cwd: "/repo" },
    ]);
  });

  it("runs the hook static checks when .github/workflows changes", async () => {
    const { context, run } = contextWith([".github/workflows/other.yml"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      ".claude/hooks/harness.sh",
      ["hook", "skill-links", "--strict"],
      { cwd: "/repo" },
    ]);
  });

  it("runs the policy tests when infra/policies changes", async () => {
    const { context, run } = contextWith(["infra/policies/opa/x.rego"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "test-opa"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "test-gatekeeper"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "test-promtool"],
      { cwd: "/repo" },
    ]);
  });

  it("runs the OpenTofu validation when infra/tofu changes", async () => {
    const { context, run } = contextWith(["infra/tofu/stacks/x/main.tf"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "validate-tofu"],
      { cwd: "/repo" },
    ]);
  });
});

describe("quick checks run the tools static checks for a docs-only change", () => {
  it("runs the tools static checks for a docs-only change, and not the hook, policy or OpenTofu checks", async () => {
    const { context, run } = contextWith(["docs/guide.md"], {});
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual(KORE_CHECK);
    expect(run.mock.calls).toContainEqual(HARNESS_CHECK);
    expect(run.mock.calls).toContainEqual([
      ".claude/hooks/harness.sh",
      ["hook", "unit-specs", "--package", "tools/kore"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).toContainEqual([
      ".claude/hooks/harness.sh",
      ["hook", "unit-specs", "--package", "tools/harness"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).not.toContainEqual([
      "mise",
      ["run", "validate-tofu"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).not.toContainEqual([
      ".claude/hooks/harness.sh",
      ["hook", "skill-links", "--strict"],
      { cwd: "/repo" },
    ]);
  });
});

describe("quick checks refuse a failed static check with its command and repair", () => {
  it("names the kore typecheck command, its output and the repair", async () => {
    const file = "tools/kore/src/cli/example.ts";
    const { context } = contextWith([file], {
      "npm --prefix tools/kore run check": {
        code: 1,
        stdout: "src/cli/example.ts(1,1): error TS2304: Cannot find name 'x'.",
        stderr: "",
      },
    });
    const refusal = await runQuickChecks(context, VALID_BODY).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).toContain(
      "`npm --prefix tools/kore run check` failed, with this output: src/cli/example.ts(1,1): error TS2304: Cannot find name 'x'.",
    );
    expect(refusal).toContain("Fix the step that the output names");
    expect(refusal).toContain("`harness pr open`");
  });

  it("names the harness check command, its output and the repair", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context } = contextWith([file], {
      "mise run harness-check": {
        code: 1,
        stdout: "src/cli/example.ts: error lint",
        stderr: "",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "`mise run harness-check` failed, with this output: src/cli/example.ts: error lint",
    );
  });

  it("names the hook static check command, its output and the repair", async () => {
    const { context } = contextWith(["skills/example/SKILL.md"], {
      ".claude/hooks/harness.sh hook skill-links --strict": {
        code: 1,
        stdout: "broken skill link",
        stderr: "",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "`.claude/hooks/harness.sh hook skill-links --strict` failed, with this output: broken skill link",
    );
  });

  it("runs the static checks before the related tests", async () => {
    const file = "tools/kore/src/cli/example.ts";
    const { context, run } = contextWith([file], {
      "npm --prefix tools/kore run check": {
        code: 1,
        stdout: "error TS2304",
        stderr: "",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "error TS2304",
    );
    expect(
      run.mock.calls.some(
        ([command, args]) =>
          command === "mise" && args[0] === "run" && args[1] === "test-related",
      ),
    ).toBe(false);
  });
});
