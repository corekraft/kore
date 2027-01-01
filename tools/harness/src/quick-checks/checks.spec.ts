import { describe, expect, it, vi } from "vitest";
import {
  inCheckout,
  knowledgeBaseRefusal,
  quoted,
  rerunOf,
  staticRefusals,
  type Checkout,
  type ChecksContext,
} from "./checks.js";

type Result = { code: number; stdout: string; stderr: string };

const AT: Checkout = { root: "/checkout", head: "abc123" };

function call(cmd: string, args: string[]) {
  return [cmd, args, { cwd: "/checkout" }];
}

const HOOK_CHECKS = [
  call(".claude/hooks/harness.sh", ["hook", "skill-links", "--strict"]),
  call(".claude/hooks/harness.sh", [
    "hook",
    "workflow-permissions",
    "--strict",
  ]),
  call(".claude/hooks/harness.sh", ["guardrail", "deny", "--check"]),
];

const TOOLS_CHECKS = [
  call("npm", ["--prefix", "tools/kore", "run", "check"]),
  call("mise", ["run", "harness-check"]),
  call(".claude/hooks/harness.sh", [
    "hook",
    "unit-specs",
    "--package",
    "tools/kore",
  ]),
  call(".claude/hooks/harness.sh", [
    "hook",
    "unit-specs",
    "--package",
    "tools/harness",
  ]),
];

function contextWith(results: Record<string, Result> = {}) {
  const run = vi.fn(
    async (command: string, args: readonly string[]): Promise<Result> => {
      const key = [command, ...args].join(" ");
      return results[key] ?? { code: 0, stdout: "", stderr: "" };
    },
  );
  const context = {
    options: {},
    deps: { runner: { run } },
  } as unknown as ChecksContext;
  return { context, run };
}

describe("quick check messages", () => {
  it("quotes a command with backticks", () => {
    expect(quoted("harness pr open")).toBe("`harness pr open`");
  });

  it("names the head in a rerun command when there is one", () => {
    expect(rerunOf("abc123")).toBe("`harness pr open --head abc123`");
  });

  it("omits the head in a rerun command when there is none", () => {
    expect(rerunOf(undefined)).toBe("`harness pr open`");
  });

  it("names the checkout and the branch when the checkout has a head", () => {
    expect(inCheckout(AT, "fix the step.")).toBe(
      "In /checkout, the checkout of abc123, fix the step.",
    );
  });

  it("names no checkout and no branch when the checkout has no head", () => {
    expect(
      inCheckout({ root: "/checkout", head: undefined }, "fix the step."),
    ).toBe("Fix the step.");
  });
});

describe("static refusals run the CI commands for each changed path", () => {
  it("runs every tools static step when tools/kore changes", async () => {
    const { context, run } = contextWith();
    await staticRefusals(context, AT, ["tools/kore/src/cli/example.ts"]);
    expect(run.mock.calls).toEqual(TOOLS_CHECKS);
  });

  it("runs every tools static step and the hook checks when tools/harness changes", async () => {
    const { context, run } = contextWith();
    await staticRefusals(context, AT, ["tools/harness/src/cli/example.ts"]);
    expect(run.mock.calls).toEqual([...TOOLS_CHECKS, ...HOOK_CHECKS]);
  });

  it("runs the tools static steps, hook checks and policy tests when .mise.toml changes", async () => {
    const { context, run } = contextWith();
    await staticRefusals(context, AT, [".mise.toml"]);
    expect(run.mock.calls).toEqual([
      ...TOOLS_CHECKS,
      ...HOOK_CHECKS,
      call("mise", ["run", "test-opa"]),
      call("mise", ["run", "test-gatekeeper"]),
      call("mise", ["run", "test-promtool"]),
    ]);
  });

  it("runs the tools, hook, policy and OpenTofu static steps when check.yml changes", async () => {
    const { context, run } = contextWith();
    await staticRefusals(context, AT, [".github/workflows/check.yml"]);
    expect(run.mock.calls).toEqual([
      ...TOOLS_CHECKS,
      ...HOOK_CHECKS,
      call("mise", ["run", "test-opa"]),
      call("mise", ["run", "test-gatekeeper"]),
      call("mise", ["run", "test-promtool"]),
      call("mise", ["run", "validate-tofu"]),
    ]);
  });

  it("runs the policy tests when a policy path changes", async () => {
    const { context, run } = contextWith();
    await staticRefusals(context, AT, ["infra/policies/opa/x.rego"]);
    expect(run.mock.calls).toEqual([
      call("mise", ["run", "test-opa"]),
      call("mise", ["run", "test-gatekeeper"]),
      call("mise", ["run", "test-promtool"]),
    ]);
  });

  it("runs the OpenTofu validation when infra/tofu changes", async () => {
    const { context, run } = contextWith();
    await staticRefusals(context, AT, ["infra/tofu/stacks/x/main.tf"]);
    expect(run.mock.calls).toEqual([call("mise", ["run", "validate-tofu"])]);
  });

  it("runs the hook static checks when a hook path changes", async () => {
    const { context, run } = contextWith();
    await staticRefusals(context, AT, ["skills/example/SKILL.md"]);
    expect(run.mock.calls).toEqual(HOOK_CHECKS);
  });

  it("runs no command when no changed path matches", async () => {
    const { context, run } = contextWith();
    await staticRefusals(context, AT, ["README.md", "tools/other/src/x.ts"]);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("static refusals name a failed command and its repair", () => {
  it("names the command, its output, the checkout, the head and the rerun", async () => {
    const { context } = contextWith({
      "npm --prefix tools/kore run check": {
        code: 1,
        stdout: "src/cli/example.ts: error TS2304",
        stderr: "",
      },
    });
    const refusal = await staticRefusals(context, AT, [
      "tools/kore/src/cli/example.ts",
    ]).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).toContain(
      "`npm --prefix tools/kore run check` failed, with this output: src/cli/example.ts: error TS2304.",
    );
    expect(refusal).toContain("In /checkout, the checkout of abc123,");
    expect(refusal).toContain("fix the step that the output names");
    expect(refusal).toContain("`harness pr open --head abc123`");
  });

  it("names the missing command when a step exits 127 and does not name npm ci", async () => {
    const { context } = contextWith({
      "mise run validate-tofu": {
        code: 127,
        stdout: "tofu: not found",
        stderr: "",
      },
    });
    const refusal = await staticRefusals(context, AT, [
      "infra/tofu/stacks/x/main.tf",
    ]).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).toContain("tofu");
    expect(refusal).toContain("install the command that the output names");
    expect(refusal).not.toContain("npm ci");
  });
});

describe("knowledge base refusal runs kb-check only for its paths", () => {
  const KB_CHECK = [
    "mise",
    ["run", "kb-check", "--", "--strict"],
    { cwd: "/checkout" },
  ];

  it.each([
    "docs/guide.md",
    "skills/example/SKILL.md",
    ".claude/rules/example.md",
  ])("runs the knowledge base check when %s changes", async (file) => {
    const { context, run } = contextWith();
    await knowledgeBaseRefusal(context, AT, [file]);
    expect(run.mock.calls).toEqual([KB_CHECK]);
  });

  it("runs no knowledge base check when no changed path is under docs, skills or .claude", async () => {
    const { context, run } = contextWith();
    await knowledgeBaseRefusal(context, AT, [
      "README.md",
      "tools/kore/src/cli/example.ts",
      "infra/catalog/flags.yaml",
    ]);
    expect(run).not.toHaveBeenCalled();
  });

  const RATE_LIMITED = [
    "kb-check: 1 finding",
    "capability status could not read its evidence: gh api graphql for the capability items was refused: API rate limit exceeded",
  ].join("\n");

  it("refuses the GitHub rate-limit output with a wait and rerun repair and no commit instruction", async () => {
    const { context } = contextWith({
      "mise run kb-check -- --strict": {
        code: 1,
        stdout: RATE_LIMITED,
        stderr: "",
      },
    });
    const refusal = await knowledgeBaseRefusal(context, AT, [
      "docs/guide.md",
    ]).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).toContain("GitHub rate limit");
    expect(refusal).toContain(
      "wait for the GitHub rate limit to reset, then rerun `harness pr open --head abc123`.",
    );
    expect(refusal).not.toContain("commit");
  });

  it("keeps the commit repair when the rate-limit output also carries another finding", async () => {
    const { context } = contextWith({
      "mise run kb-check -- --strict": {
        code: 1,
        stdout: RATE_LIMITED.replace("1 finding", "2 findings"),
        stderr: "",
      },
    });
    const refusal = await knowledgeBaseRefusal(context, AT, [
      "docs/guide.md",
    ]).then(
      () => "",
      (error: unknown) => (error as Error).message,
    );
    expect(refusal).toContain(
      "fix the step that the output names, commit and push the fix",
    );
    expect(refusal).not.toContain("wait for the GitHub rate limit");
  });
});
