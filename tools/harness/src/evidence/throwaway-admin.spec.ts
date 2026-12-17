import { describe, expect, it, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import {
  NO_THROWAWAY_NOTE,
  throwawayPasswordFor,
  withStdinPipe,
} from "./throwaway-admin.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

describe("withStdinPipe runs node through a pipe only when a password is given", () => {
  it("runs a node command through sh, with cat piping its stdin into node, when a password is given", async () => {
    const runner = new FakeRunner();

    await withStdinPipe(runner, "value").run("node", ["cli.js", "render"], {
      cwd: "/checkout",
      input: "value",
    });

    expect(runner.calls[0]).toMatchObject({
      command: "sh",
      args: ["-c", 'cat | node "$@"', "node", "cli.js", "render"],
      options: { cwd: "/checkout", input: "value" },
    });
  });

  it("runs node directly, unchanged, when no password is given", async () => {
    const runner = new FakeRunner();

    await withStdinPipe(runner, undefined).run("node", ["cli.js"], {
      cwd: "/checkout",
    });

    expect(runner.calls[0]).toMatchObject({
      command: "node",
      args: ["cli.js"],
    });
  });

  it("leaves every command other than node alone, so a diff still runs as a diff", async () => {
    const runner = new FakeRunner();

    await withStdinPipe(runner, "value").run("diff", ["-r", "base", "head"]);

    expect(runner.calls[0]).toMatchObject({
      command: "diff",
      args: ["-r", "base", "head"],
    });
  });
});

const CLI = "/repo/tools/kore/dist/src/cli/cli.js";
const USAGE_WITH_FLAG =
  "kore platform render --offline [--throwaway-admin-password-stdin]\n";
const USAGE_WITHOUT_FLAG = "kore platform render --offline\n";

function usageOf(result: Partial<FakeResponse["result"]>): FakeResponse {
  return {
    match: (command, args) => command === "node" && args.includes("help"),
    result,
  };
}

describe("throwawayPasswordFor gives a comparison a fresh value when the CLI takes the flag", () => {
  it("asks the CLI for its usage, and gives a value that is non-empty and has no line break", async () => {
    const runner = new FakeRunner([usageOf({ stdout: USAGE_WITH_FLAG })]);

    const value = await throwawayPasswordFor(runner, CLI);

    expect(runner.calls[0]).toMatchObject({
      command: "node",
      args: [CLI, "help"],
    });
    expect(value).toEqual(expect.any(String));
    expect(value).not.toBe("");
    expect(value).not.toMatch(/[\r\n]/);
  });

  it("gives each comparison its own value, so a rehearsal never reuses another's", async () => {
    const first = await throwawayPasswordFor(
      new FakeRunner([usageOf({ stdout: USAGE_WITH_FLAG })]),
      CLI,
    );
    const second = await throwawayPasswordFor(
      new FakeRunner([usageOf({ stdout: USAGE_WITH_FLAG })]),
      CLI,
    );

    expect(first).not.toBe(second);
  });
});

describe("throwawayPasswordFor gives no value, and no flag, when the CLI cannot take one", () => {
  it("gives no value when the usage does not name the flag, as for a CLI built before it", async () => {
    const runner = new FakeRunner([usageOf({ stdout: USAGE_WITHOUT_FLAG })]);

    await expect(throwawayPasswordFor(runner, CLI)).resolves.toBeUndefined();
  });

  it("fails, naming the exit code, the stderr and the fix, when the CLI cannot print its usage, rather than reading it as no flag", async () => {
    const runner = new FakeRunner([
      usageOf({ code: 1, stderr: "cannot load" }),
    ]);

    await expect(throwawayPasswordFor(runner, CLI)).rejects.toThrow(
      /exited 1.*cannot load.*rebuild/is,
    );
  });

  it("fails with a command error, which the CLI reports in text and in JSON, when the CLI cannot print its usage", async () => {
    const runner = new FakeRunner([
      usageOf({ code: 1, stderr: "cannot load" }),
    ]);

    await expect(throwawayPasswordFor(runner, CLI)).rejects.toBeInstanceOf(
      CommandError,
    );
  });

  it("names, for the report, that the renders were given no value", () => {
    expect(NO_THROWAWAY_NOTE).toContain("--throwaway-admin-password-stdin");
    expect(NO_THROWAWAY_NOTE).toContain("no throwaway admin password");
  });
});
