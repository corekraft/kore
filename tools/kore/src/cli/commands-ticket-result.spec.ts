import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  commitResult,
  readNamed,
  unpackResult,
} from "../ticket-result/index.js";
import type { CommandContext } from "./context.js";
import { ticketResultCommand } from "./commands-ticket-result.js";
import { parseArgs } from "./flags.js";

vi.mock("../ticket-result/index.js");

const runner = { run: vi.fn() };

function contextFor(action: string, args: string[]): CommandContext {
  return {
    command: "ticket-result",
    action,
    parsed: parseArgs(args),
    runner,
  } as unknown as CommandContext;
}

beforeEach(() => {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("unpack hands the result file, the repository, the worktree and the runner to unpackResult", async () => {
  vi.mocked(unpackResult).mockResolvedValue({ digest: "d", files: 1 });
  await expect(
    ticketResultCommand(contextFor("unpack", ["result.json", "repo", "wt"])),
  ).resolves.toBe(0);
  expect(unpackResult).toHaveBeenCalledWith(
    "result.json",
    "repo",
    "wt",
    runner,
  );
});

test("unpack prints the named paths beside the digest and the count, so that the reader looks at them", async () => {
  vi.mocked(unpackResult).mockResolvedValue({ digest: "d", files: 2 });
  vi.mocked(readNamed).mockResolvedValue(["docs/a.md"]);
  await expect(
    ticketResultCommand(contextFor("unpack", ["result.json", "repo", "wt"])),
  ).resolves.toBe(0);
  const printed = JSON.parse(
    (
      process.stdout.write as unknown as { mock: { calls: [string][] } }
    ).mock.calls
      .map(([text]) => text as string)
      .join(""),
  );
  expect(printed).toEqual({ digest: "d", files: 2, named: ["docs/a.md"] });
});

test("unpack names the three arguments it needs when one is missing", async () => {
  await expect(
    ticketResultCommand(contextFor("unpack", ["result.json", "repo"])),
  ).rejects.toThrow(/needs a result file, a repository and a worktree/);
});

test("commit passes the digest and the message flags to commitResult", async () => {
  vi.mocked(commitResult).mockResolvedValue("c".repeat(40));
  await expect(
    ticketResultCommand(
      contextFor("commit", [
        "result.json",
        "wt",
        "--digest",
        "abc",
        "--message",
        "docs: add a note",
      ]),
    ),
  ).resolves.toBe(0);
  expect(commitResult).toHaveBeenCalledWith(
    "result.json",
    "wt",
    "abc",
    "docs: add a note",
    runner,
  );
});

test("an unknown action names the two actions", async () => {
  await expect(
    ticketResultCommand(contextFor("push", ["result.json"])),
  ).rejects.toThrow(/two actions, unpack and commit/);
});
