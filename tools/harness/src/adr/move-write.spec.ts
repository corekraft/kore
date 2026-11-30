// A domain move whose write fails partway: the failed file is named, the cause is kept and the recovery is given, and nothing is staged (#2315).
// ADR: 0193

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import { ROOT, fakeFileSystem } from "./adr-support.js";
import { parseClassification } from "./classification.js";
import { AdrError } from "./layout.js";
import { adrFiles } from "./lookup.js";
import { planMove, type MovePlan } from "./move-plan.js";
import { moveDomain } from "./move.js";

vi.mock("./classification.js", async (original) => ({
  ...(await original<typeof import("./classification.js")>()),
  parseClassification: vi.fn(),
}));
vi.mock("./lookup.js", async (original) => ({
  ...(await original<typeof import("./lookup.js")>()),
  adrFiles: vi.fn(),
}));
vi.mock("./move-plan.js", () => ({ planMove: vi.fn() }));

const parse = vi.mocked(parseClassification);
const files = vi.mocked(adrFiles);
const plan = vi.mocked(planMove);

const LIST = [{ number: "0002", home: "cli", why: "the CLI" }];
const ADRS = [{ path: "docs/decisions/0002-second.md", number: "0002" }];
const PLAN: MovePlan = {
  moves: [
    {
      from: "docs/decisions/0002-second.md",
      to: "docs/domains/cli/decisions/0002-second.md",
    },
  ],
  writes: [
    { path: "docs/decisions/moved.md", text: "moved list" },
    { path: "docs/index.md", text: "new index" },
  ],
};
const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
const OPTIONS = { dryRun: false, main: "origin/main" };

/** A runner that answers the charter check and the file list, and records every call. */
function fakeRunner() {
  const run = vi.fn<Runner["run"]>((_command, args) => {
    if (args[0] === "cat-file") {
      return Promise.resolve(ok());
    }
    if (args[0] === "ls-files") {
      return Promise.resolve(ok("docs/index.md\0"));
    }
    return Promise.resolve(ok());
  });
  return { runner: { run }, run };
}

beforeEach(() => {
  parse.mockReturnValue(LIST);
  files.mockResolvedValue(ADRS);
  plan.mockReturnValue(PLAN);
});

describe("moveDomain: a write that fails partway", () => {
  it("names the file that could not be written, its cause and how to recover, and stages nothing", async () => {
    const fs = fakeFileSystem({
      "docs/decisions/classification.yaml": "the list",
      "docs/index.md": "old index",
    });
    fs.writeFile.mockRejectedValueOnce(new Error("EACCES: permission denied"));
    const { runner, run } = fakeRunner();
    await expect(
      moveDomain({ runner, fs }, ROOT, "cli", OPTIONS),
    ).rejects.toThrow(
      new AdrError(
        "docs/decisions/moved.md could not be written: EACCES: permission denied. Discard the partial move with git restore --staged --worktree -- . (every uncommitted change in this worktree) and git clean -fd -- docs/domains/cli docs/decisions/moved.md, then rerun from fresh main.",
      ),
    );
    expect(run.mock.calls.map(([, args]) => args[0])).not.toContain("add");
  });

  it("tells a partial failure to resume by discarding the domain's folder and rerunning from fresh main", async () => {
    const fs = fakeFileSystem({
      "docs/decisions/classification.yaml": "the list",
      "docs/index.md": "old index",
    });
    fs.writeFile.mockRejectedValueOnce(new Error("ENOSPC: no space left"));
    const { runner } = fakeRunner();
    const failure = await moveDomain({ runner, fs }, ROOT, "cli", OPTIONS).then(
      () => null,
      (error: unknown) => error,
    );
    const message = failure instanceof Error ? failure.message : "";
    expect(message).toContain("git restore --staged --worktree -- .");
    expect(message).toContain("git clean -fd -- docs/domains/cli");
    expect(message).toMatch(/then rerun from fresh main\.$/);
  });

  it("covers a write outside docs, so the discard restores every path the plan writes", async () => {
    const outside = "skills/pin-upgrade/references/chart-checks.md";
    plan.mockReturnValueOnce({
      moves: [],
      writes: [{ path: outside, text: "new text" }],
    });
    const fs = fakeFileSystem({
      "docs/decisions/classification.yaml": "the list",
      "docs/index.md": "old index",
      [outside]: "old text",
    });
    fs.writeFile.mockRejectedValueOnce(new Error("EIO: i/o error"));
    const { runner } = fakeRunner();
    const failure = await moveDomain({ runner, fs }, ROOT, "cli", OPTIONS).then(
      () => null,
      (error: unknown) => error,
    );
    const message = failure instanceof Error ? failure.message : "";
    expect(message).toContain(
      `${outside} could not be written: EIO: i/o error.`,
    );
    expect(message).toContain("git restore --staged --worktree -- .");
  });
});
