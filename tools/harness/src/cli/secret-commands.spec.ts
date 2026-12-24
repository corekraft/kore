import { describe, expect, it, vi } from "vitest";
import type { CommandContext, CliDeps } from "../runtime/index.js";
import { FINDINGS_EXIT, SCAN_ARGS } from "../evidence/index.js";
import { secretCommands } from "./secret-commands.js";

const finding = `${JSON.stringify({ DetectorName: "AWS", Raw: "AKIA-VALUE" })}\n`;

function contextWith(
  operand: string | undefined,
  scan: { code: number; stdout: string },
) {
  const deps = {
    cwd: "/repo",
    root: async () => "/repo",
    fs: {
      readFile: vi.fn(async () => 'one\n{"key":"AKIA-VALUE"}\n'),
    },
    runner: {
      run: vi.fn(async () => ({
        stdout: scan.stdout,
        stderr: "",
        code: scan.code,
      })),
    },
    stdout: vi.fn(),
    stderr: vi.fn(),
  };
  const context = {
    json: false,
    options: {},
    operand,
    deps: deps as unknown as CliDeps,
  } satisfies Partial<CommandContext>;
  return { context: context as CommandContext, deps };
}

describe("harness secret scan", () => {
  it("reports each secret line by file and line on stderr, and still exits zero in audit mode", async () => {
    const { context, deps } = contextWith("ledger.jsonl", {
      code: FINDINGS_EXIT,
      stdout: finding,
    });
    expect(await secretCommands["scan"]!.run(context)).toBe(0);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining(
        "ledger.jsonl holds a secret the scan flags (AWS) at line 2",
      ),
    );
    expect(deps.stderr).not.toHaveBeenCalledWith(
      expect.stringContaining("AKIA-VALUE"),
    );
    expect(deps.runner.run).toHaveBeenCalledWith(
      "trufflehog",
      [...SCAN_ARGS],
      expect.objectContaining({ input: 'one\n{"key":"AKIA-VALUE"}\n' }),
    );
  });

  it("names the file to scan and exits with a usage error when none is given", async () => {
    const { context, deps } = contextWith(undefined, { code: 0, stdout: "" });
    expect(await secretCommands["scan"]!.run(context)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("No file to scan"),
    );
    expect(deps.fs.readFile).not.toHaveBeenCalled();
  });

  it("fails the scan of a file when the findings exit reads no finding, and prints no scanner output", async () => {
    const leaked = ["made", "up", "scanner", "output"].join("-");
    const { context, deps } = contextWith("ledger.jsonl", {
      code: FINDINGS_EXIT,
      stdout: `${JSON.stringify({ Raw: leaked })}\n`,
    });
    await expect(secretCommands["scan"]!.run(context)).rejects.toThrow(
      "The secret scan of ledger.jsonl exited 183 with no finding it could read",
    );
    expect(deps.stderr).not.toHaveBeenCalledWith(
      expect.stringContaining(leaked),
    );
  });
});
