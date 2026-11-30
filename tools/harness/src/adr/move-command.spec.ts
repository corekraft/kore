// harness adr move: one domain's ADRs moved into its folder, through the command table (#2315).
// ADR: 0193

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Command } from "../runtime/index.js";
import { ROOT, fakeDeps, fakeFileSystem } from "./adr-support.js";
import { moveCommand } from "./move-command.js";
import { AdrError } from "./layout.js";
import { moveDomain, type MoveReport } from "./move.js";

vi.mock("./move.js", () => ({ moveDomain: vi.fn() }));

const move = vi.mocked(moveDomain);

const REPORT: MoveReport = {
  slug: "cli",
  dryRun: false,
  moves: [
    {
      from: "docs/decisions/0001-cli.md",
      to: "docs/domains/cli/decisions/0001-cli.md",
    },
  ],
  writes: ["docs/decisions/moved.md", "docs/index.md"],
};

const command = (): Command => moveCommand;

beforeEach(() => {
  move.mockResolvedValue(REPORT);
});

describe("adr move through the command table", () => {
  it("moves the named domain against origin/main in the repository root and prints each move and write", async () => {
    const fs = fakeFileSystem();
    const { deps, mocks } = fakeDeps(fs);
    expect(
      await command().run({ json: false, operand: "cli", options: {}, deps }),
    ).toBe(0);
    expect(move.mock.calls).toEqual([
      [
        { runner: deps.runner, fs },
        ROOT,
        "cli",
        { dryRun: false, main: "origin/main" },
      ],
    ]);
    expect(mocks.stdout.mock.calls).toEqual([
      [
        "Moved docs/decisions/0001-cli.md to docs/domains/cli/decisions/0001-cli.md\nWrote docs/decisions/moved.md\nWrote docs/index.md\n",
      ],
    ]);
  });

  it("passes --dry-run and --main through and says what it would do", async () => {
    move.mockResolvedValue({ ...REPORT, dryRun: true });
    const { deps, mocks } = fakeDeps();
    await command().run({
      json: false,
      operand: "cli",
      options: { "dry-run": true, main: "main" },
      deps,
    });
    expect(move.mock.calls[0]?.[3]).toEqual({ dryRun: true, main: "main" });
    expect(mocks.stdout.mock.calls).toEqual([
      [
        "Would move docs/decisions/0001-cli.md to docs/domains/cli/decisions/0001-cli.md\nWould write docs/decisions/moved.md\nWould write docs/index.md\n",
      ],
    ]);
  });

  it("prints the report as one object with --json", async () => {
    const { deps, mocks } = fakeDeps();
    await command().run({ json: true, operand: "cli", options: {}, deps });
    expect(mocks.stdout.mock.calls).toEqual([[`${JSON.stringify(REPORT)}\n`]]);
  });

  it("says the domain is already moved when a run changes nothing", async () => {
    move.mockResolvedValue({ ...REPORT, moves: [], writes: [] });
    const { deps, mocks } = fakeDeps();
    expect(
      await command().run({ json: false, operand: "cli", options: {}, deps }),
    ).toBe(0);
    expect(mocks.stdout.mock.calls).toEqual([
      [
        "Nothing to change: every cli ADR is in docs/domains/cli/decisions and every link is current.\n",
      ],
    ]);
  });
});

describe("adr move refusals", () => {
  it("refuses a missing domain slug, moving nothing", async () => {
    const { deps, mocks } = fakeDeps();
    expect(await command().run({ json: false, options: {}, deps })).toBe(1);
    expect(move).not.toHaveBeenCalled();
    expect(mocks.stderr.mock.calls).toEqual([
      [
        "Missing domain slug; run `harness adr move <slug>`, such as `harness adr move cli --dry-run`.\n",
      ],
    ]);
  });

  it("turns a repository root that cannot be found into exit 1, moving nothing", async () => {
    const { deps, mocks } = fakeDeps();
    mocks.root.mockRejectedValue(new Error("not in a kore checkout"));
    expect(
      await command().run({ json: true, operand: "cli", options: {}, deps }),
    ).toBe(1);
    expect(move).not.toHaveBeenCalled();
    expect(mocks.stderr.mock.calls).toEqual([
      [`${JSON.stringify({ error: "not in a kore checkout" })}\n`],
    ]);
  });

  it("rethrows an error the move does not expect, unchanged", async () => {
    const crash = new TypeError("bug");
    move.mockRejectedValue(crash);
    const { deps } = fakeDeps();
    await expect(
      command().run({ json: false, operand: "cli", options: {}, deps }),
    ).rejects.toBe(crash);
  });

  it("turns the move's refusal into exit 1 with its message on stderr", async () => {
    move.mockRejectedValue(
      new AdrError("docs/domains/cli/CHARTER.md is not on origin/main."),
    );
    const { deps, mocks } = fakeDeps();
    expect(
      await command().run({ json: false, operand: "cli", options: {}, deps }),
    ).toBe(1);
    expect(mocks.stderr.mock.calls).toEqual([
      ["docs/domains/cli/CHARTER.md is not on origin/main.\n"],
    ]);
    expect(mocks.stdout).not.toHaveBeenCalled();
  });
});
