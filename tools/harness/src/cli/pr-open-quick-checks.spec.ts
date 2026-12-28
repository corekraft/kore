import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";
import { quickChecksOf } from "./pr-open-quick-checks.js";

vi.mock("./pr-open-review.js", () => ({
  localFlagOn:
    vi.fn<(context: CommandContext, flag: string) => Promise<boolean>>(),
}));
vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  patternNoneOn: vi.fn().mockResolvedValue(false),
  activationOn: vi.fn().mockResolvedValue(false),
}));

const VALID_BODY = "Summary.\n\nSafety pattern: no-behaviour-change\n";

type Result = { code: number; stdout: string; stderr: string };

function contextWith(
  changed: string[],
  results: Record<string, Result>,
  deleted: string[] = [],
  options: Record<string, string | boolean> = {},
) {
  const run = vi.fn(
    async (command: string, args: string[]): Promise<Result> => {
      const key = [command, ...args].join(" ");
      if (
        /^git diff --name-only --diff-filter=d origin\/.+\.\.\.HEAD$/.test(key)
      ) {
        return { code: 0, stdout: changed.join("\n"), stderr: "" };
      }
      if (key === "git diff --name-only origin/main...HEAD") {
        return {
          code: 0,
          stdout: [...changed, ...deleted].join("\n"),
          stderr: "",
        };
      }
      return results[key] ?? { code: 0, stdout: "", stderr: "" };
    },
  );
  const stderr = vi.fn<(text: string) => void>();
  const context = {
    options,
    deps: {
      runner: { run },
      root: () => Promise.resolve("/repo"),
      fs: { readFile: vi.fn(), exists: vi.fn() },
      cwd: "/repo",
      stdout: vi.fn(),
      stderr,
      env: {},
    },
  } as unknown as CommandContext;
  return { context, run, stderr };
}

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
  vi.mocked(localFlagOn).mockResolvedValue(true);
});

describe("pr open quick checks, behind the pr-open-quick-checks flag", () => {
  it("refuses a body with no Safety pattern line, names the declaration reason, and checks no file", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context, run } = contextWith([file], {});
    await expect(quickChecksOf(context, "Summary.\n")).rejects.toThrow(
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
    await expect(quickChecksOf(context, VALID_BODY)).resolves.toBeUndefined();
  });

  it("does nothing, even for a body with no declaration, while the flag is off", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    const { context, run } = contextWith([], {});
    await expect(quickChecksOf(context, "Summary.\n")).resolves.toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a changed file with a style fault and names the repair command", async () => {
    const file = "tools/harness/src/cli/example.ts";
    const { context } = contextWith([file], {
      [`tools/kore/node_modules/.bin/prettier --check ${file}`]: {
        code: 1,
        stdout: "",
        stderr: `[warn] ${file}`,
      },
    });
    await expect(quickChecksOf(context, VALID_BODY)).rejects.toThrow(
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
    await expect(quickChecksOf(context, VALID_BODY)).rejects.toThrow(
      "README.md Commands section",
    );
  });
});

describe("pr open quick checks skip files the format check cannot read, and name only the README repair that applies", () => {
  it("does not check a file the PR deletes, so a deleted file never refuses the PR", async () => {
    const gone = "tools/harness/src/cli/gone.ts";
    const { context } = contextWith(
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
    await expect(quickChecksOf(context, VALID_BODY)).resolves.toBeUndefined();
  });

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
    await expect(quickChecksOf(context, VALID_BODY)).resolves.toBeUndefined();
  });

  it("reports a README check that fails for another reason with its output, and names no README repair", async () => {
    const { context } = contextWith(["tools/kore/src/cli/commands.ts"], {
      "mise run test-related tools/kore/src/cli/readme-commands.spec.ts": {
        code: 1,
        stdout: "",
        stderr: "error TS2304: Cannot find name 'missingThing'.",
      },
    });
    await expect(quickChecksOf(context, VALID_BODY)).rejects.toThrow("TS2304");
    const failure = await quickChecksOf(context, VALID_BODY).then(
      () => undefined,
      (error: unknown) => error,
    );
    expect((failure as Error).message).not.toContain(
      "does not name every kore command",
    );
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
    await expect(quickChecksOf(context, VALID_BODY)).resolves.toBeUndefined();
  });
});

describe("pr open quick checks check the named base, refuse a named head, and say when prettier cannot start", () => {
  it("refuses a named --head, since the checks read the current checkout", async () => {
    const { context } = contextWith([], {}, [], { head: "other-branch" });
    await expect(quickChecksOf(context, VALID_BODY)).rejects.toThrow(
      "cannot check the branch that --head names",
    );
  });

  it("lists the changed files of the named --base, not of main", async () => {
    const { context, run } = contextWith([], {}, [], { base: "release" });
    await quickChecksOf(context, VALID_BODY);
    expect(run.mock.calls).toContainEqual([
      "git",
      ["diff", "--name-only", "--diff-filter=d", "origin/release...HEAD"],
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
    await expect(quickChecksOf(context, VALID_BODY)).rejects.toThrow(
      "npm --prefix tools/kore ci",
    );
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
    await expect(quickChecksOf(context, VALID_BODY)).resolves.toBeUndefined();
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
    await expect(quickChecksOf(context, VALID_BODY)).rejects.toThrow(
      `mise run format ${config}`,
    );
  });
});

describe("pr open quick checks skip themselves, with a warning, when the local overlay cannot be read", () => {
  it("warns on stderr and skips the checks when the flag cannot be read", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(
      new FlagError("the local overlay is malformed"),
    );
    const { context, run, stderr } = contextWith([], {});
    await expect(quickChecksOf(context, "Summary.\n")).resolves.toBeUndefined();
    expect(run).not.toHaveBeenCalled();
    expect(stderr).toHaveBeenCalledWith(
      expect.stringContaining("pr-open-quick-checks was not read"),
    );
  });

  it("rethrows any other error from reading the flag", async () => {
    vi.mocked(localFlagOn).mockRejectedValue(new Error("the disk is gone"));
    const { context } = contextWith([], {});
    await expect(quickChecksOf(context, VALID_BODY)).rejects.toThrow(
      "the disk is gone",
    );
  });
});
