import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { sessionReviewPorts } from "./review-run-io.js";

// `harness review run` hands the reviewer's brief, which carries the diff, to session spawn. A brief over the inline
// limit must travel as a file named by --brief-file, so no argv element of the spawn exceeds one kernel argument (#3037).

vi.mock("./review-gh.js", () => ({ ghReviewIo: vi.fn(() => ({})) }));
vi.mock("./judge-shared.js", () => ({ openJudgeLedger: vi.fn(() => ({})) }));
vi.mock("../session/index.js", async () => ({
  ...(await vi.importActual<typeof import("../session/index.js")>(
    "../session/index.js",
  )),
  terminalsFor: vi.fn(() => ({})),
  SessionRegistry: { open: vi.fn(() => ({})) },
}));

const ROOT = "/repo";
const KIB = 1024;

describe("review run spawns the reviewer with a brief over the inline limit as --brief-file (#3037)", () => {
  let run: ReturnType<typeof vi.fn<Runner["run"]>>;
  let writeFile: ReturnType<
    typeof vi.fn<(path: string, text: string) => Promise<void>>
  >;
  let context: CommandContext;

  beforeEach(() => {
    run = vi.fn<Runner["run"]>(() =>
      Promise.resolve({ stdout: "", stderr: "", code: 0 }),
    );
    writeFile = vi.fn<(path: string, text: string) => Promise<void>>(() =>
      Promise.resolve(),
    );
    context = {
      deps: {
        root: () => Promise.resolve(ROOT),
        runner: { run },
        fs: { writeFile },
      },
    } as unknown as CommandContext;
  });

  it("writes a 200 000 byte brief to the checkout's .kore/brief and spawns with --brief-file, no argv element over 128 KiB", async () => {
    const brief = "d".repeat(200_000);
    const path = `${ROOT}/.kore/brief/pr42-reviewer.task.md`;

    await (await sessionReviewPorts(context)).spawn("pr42-reviewer", brief);

    expect(writeFile).toHaveBeenCalledExactlyOnceWith(path, brief);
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
    const [, args] = run.mock.calls[0] ?? [];
    expect(args?.filter((arg) => Buffer.byteLength(arg) > 128 * KIB)).toEqual(
      [],
    );
  });

  it("keeps a brief under the limit inline as --brief, writing no file", async () => {
    await (await sessionReviewPorts(context)).spawn("pr42-reviewer", "BRIEF");

    expect(writeFile).not.toHaveBeenCalled();
    expect(run.mock.calls[0]?.[1]).toContain("--brief");
    expect(run.mock.calls[0]?.[1]).toContain("BRIEF");
  });
});
