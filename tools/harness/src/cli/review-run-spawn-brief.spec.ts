import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { briefFlags } from "../session/index.js";
import { sessionReviewPorts } from "./review-run-io.js";

// `harness review run` hands the reviewer's brief, which carries the diff, to session spawn through briefFlags, the
// session domain's helper that names an oversized brief's file with --brief-file (#3037). briefFlags is another unit,
// so it is stood in here; brief-argv.spec.ts asserts the file write and the 128 KiB limit.

vi.mock("./review-gh.js", () => ({ ghReviewIo: vi.fn(() => ({})) }));
vi.mock("./judge-shared.js", () => ({ openJudgeLedger: vi.fn(() => ({})) }));
vi.mock("../session/index.js", () => ({
  briefFlags: vi.fn(
    (_fs: unknown, _root: string, _name: string, brief: string) =>
      Promise.resolve(["--brief", brief]),
  ),
  terminalsFor: vi.fn(() => ({})),
  SessionRegistry: { open: vi.fn(() => ({})) },
}));

const ROOT = "/repo";
const FS = {
  writeFile: vi.fn<(path: string, text: string) => Promise<void>>(),
};

describe("review run spawns the reviewer with the flags briefFlags returns for its brief (#3037)", () => {
  let run: ReturnType<typeof vi.fn<Runner["run"]>>;
  let context: CommandContext;

  beforeEach(() => {
    run = vi.fn<Runner["run"]>(() =>
      Promise.resolve({ stdout: "", stderr: "", code: 0 }),
    );
    context = {
      deps: {
        root: () => Promise.resolve(ROOT),
        runner: { run },
        fs: FS,
      },
    } as unknown as CommandContext;
  });

  it("asks briefFlags for a 200 000 byte brief under the checkout and spawns with the --brief-file it returns", async () => {
    const brief = "d".repeat(200_000);
    const path = `${ROOT}/.kore/brief/pr42-reviewer.task.md`;
    vi.mocked(briefFlags).mockResolvedValueOnce(["--brief-file", path]);

    await (await sessionReviewPorts(context)).spawn("pr42-reviewer", brief);

    expect(briefFlags).toHaveBeenCalledExactlyOnceWith(
      FS,
      ROOT,
      "pr42-reviewer",
      brief,
    );
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "node",
      [
        "skills/bin/harness.mjs",
        "session",
        "spawn",
        "--role",
        "principles-review",
        "--name",
        "pr42-reviewer",
        "--brief-file",
        path,
        "--no-wait",
      ],
      { cwd: ROOT },
    );
  });

  it("spawns with the --brief the helper returns for a brief under the limit", async () => {
    await (await sessionReviewPorts(context)).spawn("pr42-reviewer", "BRIEF");

    expect(run).toHaveBeenCalledExactlyOnceWith(
      "node",
      [
        "skills/bin/harness.mjs",
        "session",
        "spawn",
        "--role",
        "principles-review",
        "--name",
        "pr42-reviewer",
        "--brief",
        "BRIEF",
        "--no-wait",
      ],
      { cwd: ROOT },
    );
  });
});
