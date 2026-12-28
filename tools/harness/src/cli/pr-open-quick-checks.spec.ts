import { beforeEach, describe, expect, it, vi } from "vitest";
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

function contextWith(changed: string[], results: Record<string, Result>) {
  const run = vi.fn(
    async (command: string, args: string[]): Promise<Result> => {
      const key = [command, ...args].join(" ");
      if (key === "git diff --name-only origin/main...HEAD") {
        return { code: 0, stdout: changed.join("\n"), stderr: "" };
      }
      return results[key] ?? { code: 0, stdout: "", stderr: "" };
    },
  );
  const context = {
    options: {},
    deps: {
      runner: { run },
      root: () => Promise.resolve("/repo"),
      fs: { readFile: vi.fn(), exists: vi.fn() },
      cwd: "/repo",
      stdout: vi.fn(),
      stderr: vi.fn(),
      env: {},
    },
  } as unknown as CommandContext;
  return { context, run };
}

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
  vi.mocked(localFlagOn).mockResolvedValue(true);
});

describe("pr open quick checks, behind the pr-open-quick-checks flag", () => {
  it("refuses a body with no Safety pattern line, names the declaration reason, and checks no file", async () => {
    const { context, run } = contextWith([], {});
    await expect(quickChecksOf(context, "Summary.\n")).rejects.toThrow(
      "PR body declaration",
    );
    expect(run).not.toHaveBeenCalledWith(
      expect.stringContaining("prettier"),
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
