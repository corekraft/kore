import { expect, test, vi } from "vitest";
import { parseArgs } from "./flags.js";
import type { CommandContext } from "./context.js";
import { mainCheckoutOf, relayRunCommand } from "./commands-relay-run.js";

test("kore relay run refuses a missing goal, an unknown action and a bad limit before any call", async () => {
  const run = vi.fn();
  const context = (action: string, args: string[]) =>
    ({ action, parsed: parseArgs(args), repository: { root: "/repo" }, runner: { run }, json: false }) as unknown as CommandContext;

  await expect(relayRunCommand(context("run", ["--owner", "junners"]))).rejects.toThrow(/--goal <issue number>/);
  await expect(relayRunCommand(context("list", ["--goal", "100", "--owner", "junners"]))).rejects.toThrow(/has one action, run/);
  await expect(relayRunCommand(context("run", ["--goal", "100", "--owner", "junners", "--limit", "0"]))).rejects.toThrow(/--limit/);
  expect(run).not.toHaveBeenCalled();
});

test("kore relay finds the main checkout as its run root from a worktree, so every worktree shares one run record", async () => {
  const run = vi.fn(async () => ({ stdout: "/repo/.git\n", stderr: "", code: 0 }));
  await expect(mainCheckoutOf({ run } as never, "/repo/.claude/worktrees/relay-next-turns")).resolves.toBe("/repo");
  const [command, args, options] = run.mock.calls[0] as unknown as [string, string[], unknown];
  expect(command).toMatch(/^git$/);
  expect(args).toEqual(["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  expect(options).toEqual({ cwd: "/repo/.claude/worktrees/relay-next-turns" });
});
