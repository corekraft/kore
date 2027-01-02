import { describe, expect, it, vi } from "vitest";
import { runQuickChecks } from "./quick-checks.js";
import { contextWith, VALID_BODY, WORKTREES } from "./quick-checks-support.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

describe("quick checks refuse a body with no valid declaration, and skip the declaration when a caller gives no body", () => {
  it("refuses a body with no Safety pattern line, names the declaration reason, and checks no file", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context, run } = contextWith([file], {});
    await expect(runQuickChecks(context, "Summary.\n")).rejects.toThrow(
      "PR body declaration",
    );
    expect(run).not.toHaveBeenCalledWith(
      "tools/kore/node_modules/.bin/prettier",
      expect.anything(),
      expect.anything(),
    );
  });

  it("passes a body whose last line is a valid Safety pattern line, when nothing else fails", async () => {
    const { context } = contextWith([], {});
    await expect(runQuickChecks(context, VALID_BODY)).resolves.toBeUndefined();
  });

  it("checks no declaration when the caller gives no body", async () => {
    const { context } = contextWith([], {});
    await expect(runQuickChecks(context, undefined)).resolves.toBeUndefined();
  });
});

describe("quick checks refuse a style fault and a README gap, with the repair", () => {
  it("refuses a changed file with a style fault and names the repair command", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context } = contextWith([file], {
      [`tools/kore/node_modules/.bin/prettier --check ${file}`]: {
        code: 1,
        stdout: "",
        stderr: `[warn] ${file}`,
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      `mise run format ${file}`,
    );
  });

  it("refuses a new kore command that the README does not name, and names the README section to fix", async () => {
    const { context } = contextWith(["tools/kore/src/cli/commands.ts"], {
      "mise run test-related tools/kore/src/cli/readme-commands.spec.ts": {
        code: 1,
        stdout: "kore new-command is missing from the README Commands section",
        stderr: "",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "README.md Commands section",
    );
  });

  it("reports a README check that fails for another reason with its output, and names no README repair", async () => {
    const { context } = contextWith(["tools/kore/src/cli/commands.ts"], {
      "mise run test-related tools/kore/src/cli/readme-commands.spec.ts": {
        code: 1,
        stdout: "",
        stderr: "error TS2304: Cannot find name 'missingThing'.",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow("TS2304");
    const failure = await runQuickChecks(context, VALID_BODY).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect((failure as Error).message).not.toContain(
      "does not name every kore command",
    );
  });
});

describe("quick checks skip a deleted file in the format check and keep its path in the static gates", () => {
  it("does not run the format check on a deleted file, while the static gates still see its path", async () => {
    const gone = "tools/harness/src/cli/gone.ts";
    const { context, run } = contextWith(
      [],
      {
        [`tools/kore/node_modules/.bin/prettier --check ${gone}`]: {
          code: 2,
          stdout: "",
          stderr: `[error] No files matching the pattern were found: "${gone}".`,
        },
      },
      [gone],
    );
    await expect(runQuickChecks(context, VALID_BODY)).resolves.toBeUndefined();
    expect(
      run.mock.calls.some(
        ([command]) => command === "tools/kore/node_modules/.bin/prettier",
      ),
    ).toBe(false);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "harness-check"],
      { cwd: "/repo" },
    ]);
  });
});

describe("quick checks skip files the format check cannot read", () => {
  it("does not check a Helm chart template, which is not plain YAML", async () => {
    const template =
      "infra/charts/agent-runtime-certificate/templates/certificate.yaml";
    const { context } = contextWith([template], {
      [`tools/kore/node_modules/.bin/prettier --check ${template}`]: {
        code: 2,
        stdout: "",
        stderr: "[error] SyntaxError: unexpected token in template",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).resolves.toBeUndefined();
  });

  it("does not check a Helm template under apps, which is not plain YAML either", async () => {
    const template = "apps/reference/charts/workload/templates/workloads.yaml";
    const { context } = contextWith([template], {
      [`tools/kore/node_modules/.bin/prettier --check ${template}`]: {
        code: 2,
        stdout: "",
        stderr: "[error] SyntaxError: unexpected token in template",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).resolves.toBeUndefined();
  });

  it("does not check a file the hook does not format, such as the flag catalog", async () => {
    const catalog = "infra/catalog/flags.yaml";
    const { context } = contextWith([catalog], {
      [`tools/kore/node_modules/.bin/prettier --check ${catalog}`]: {
        code: 1,
        stdout: "",
        stderr: `[warn] ${catalog}`,
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).resolves.toBeUndefined();
  });

  it("checks a changed kore lint-staged config, which the hook formats", async () => {
    const config = "tools/kore/lint-staged.config.js";
    const { context } = contextWith([config], {
      [`tools/kore/node_modules/.bin/prettier --check ${config}`]: {
        code: 1,
        stdout: "",
        stderr: `[warn] ${config}`,
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      `mise run format ${config}`,
    );
  });
});

describe("quick checks check the named base, and say when prettier cannot start", () => {
  it("lists the format files and the CI changed files of the named --base, not of main", async () => {
    const { context, run } = contextWith([], {}, [], { base: "release" });
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      "git",
      ["diff", "--name-only", "--diff-filter=d", "origin/release...HEAD"],
      expect.anything(),
    ]);
    expect(run.mock.calls).toContainEqual([
      "git",
      ["diff", "--no-renames", "--name-only", "origin/release...HEAD"],
      expect.anything(),
    ]);
  });

  it("says that prettier could not start and names the install, when its exit code is 127", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context } = contextWith([file], {
      [`tools/kore/node_modules/.bin/prettier --check ${file}`]: {
        code: 127,
        stdout: "",
        stderr: "not found",
      },
    });
    await expect(runQuickChecks(context, VALID_BODY)).rejects.toThrow(
      "npm --prefix tools/kore ci",
    );
  });
});

describe("quick checks name the rerun command the caller passes in each repair", () => {
  it("names the caller's rerun command in a refusal without --head", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context } = contextWith([file], {
      [`tools/kore/node_modules/.bin/prettier --check ${file}`]: {
        code: 1,
        stdout: "",
        stderr: `[warn] ${file}`,
      },
    });
    await expect(
      runQuickChecks(context, VALID_BODY, "harness pr quick-checks"),
    ).rejects.toThrow(
      "tools/harness/src/cli/example.ts fails the format check. Run `mise run format tools/harness/src/cli/example.ts`, commit and push the fix, then rerun `harness pr quick-checks`.",
    );
  });

  it("names the caller's rerun command and the --head branch in a refusal for a named --head", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context } = contextWith(
      [file],
      {
        "git worktree list --porcelain": WORKTREES,
        [`tools/kore/node_modules/.bin/prettier --check ${file}`]: {
          code: 1,
          stdout: "",
          stderr: `[warn] ${file}`,
        },
      },
      [],
      { head: "other-branch" },
    );
    await expect(
      runQuickChecks(context, VALID_BODY, "harness pr quick-checks"),
    ).rejects.toThrow(
      "tools/harness/src/cli/example.ts fails the format check. In /wt/other, the checkout of other-branch, run `mise run format tools/harness/src/cli/example.ts`, commit and push the fix, then rerun `harness pr quick-checks --head other-branch`.",
    );
  });
});

describe("quick checks give the static and knowledge-base gates the CI changed-file list", () => {
  it("runs the static and knowledge-base checks for a deleted file", async () => {
    const { context, run } = contextWith([], {}, [
      "docs/gone.md",
      "infra/tofu/stacks/x/main.tf",
    ]);
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "validate-tofu"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "kb-check", "--", "--strict"],
      { cwd: "/repo" },
    ]);
  });

  it("does not pass a deleted spec to test-related, while a deleted tofu file still starts the tofu step", async () => {
    const { context, run } = contextWith([], {}, [
      "tools/harness/src/cli/gone.spec.ts",
      "infra/tofu/stacks/x/main.tf",
    ]);
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "validate-tofu"],
      { cwd: "/repo" },
    ]);
    expect(
      run.mock.calls.some(
        ([command, args]) =>
          command === "mise" && args[0] === "run" && args[1] === "test-related",
      ),
    ).toBe(false);
  });

  it("runs the static and knowledge-base checks for the old path of a renamed file", async () => {
    const { context, run } = contextWith(["apps/guide.md"], {}, [
      "docs/old.md",
      "infra/tofu/stacks/x/main.tf",
    ]);
    await runQuickChecks(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "validate-tofu"],
      { cwd: "/repo" },
    ]);
    expect(run.mock.calls).toContainEqual([
      "mise",
      ["run", "kb-check", "--", "--strict"],
      { cwd: "/repo" },
    ]);
  });
});
