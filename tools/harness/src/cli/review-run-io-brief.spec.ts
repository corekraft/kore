import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandContext, Runner } from "../runtime/index.js";
import { briefArgs, terminalsFor } from "../session/index.js";
import { openJudgeLedger } from "./judge-shared.js";
import { ghReviewIo, type ReviewIo } from "./review-gh.js";
import { sessionReviewPorts } from "./review-run-io.js";

vi.mock("../judge/index.js", () => {
  class ErrorStandIn extends Error {}
  return { JudgeError: ErrorStandIn, UPSTREAM_RULE: "judge-upstream-gate" };
});
vi.mock("./review-gh.js", () => ({ ghReviewIo: vi.fn() }));
vi.mock("./judge-shared.js", () => ({ openJudgeLedger: vi.fn() }));
vi.mock("../session/index.js", () => ({
  briefArgs: vi.fn(),
  endOnHc: vi.fn(),
  terminalsFor: vi.fn(),
  SessionRegistry: { open: vi.fn() },
}));

const ROOT = "/repo";
const FILE = `${ROOT}/.kore/brief/pr42-reviewer.task.md`;

let run: ReturnType<typeof vi.fn<Runner["run"]>>;
let context: CommandContext;

beforeEach(() => {
  vi.resetAllMocks();
  run = vi.fn<Runner["run"]>().mockResolvedValue({
    stdout: "",
    stderr: "",
    code: 0,
  });
  vi.mocked(ghReviewIo).mockResolvedValue({} as unknown as ReviewIo);
  vi.mocked(openJudgeLedger).mockResolvedValue(
    {} as Awaited<ReturnType<typeof openJudgeLedger>>,
  );
  vi.mocked(terminalsFor).mockReturnValue(
    {} as ReturnType<typeof terminalsFor>,
  );
  context = {
    deps: {
      root: () => Promise.resolve(ROOT),
      fs: { writeFile: vi.fn() },
      runner: { run },
      clock: { now: () => new Date("2026-12-02T10:00:00.000Z") },
      stderr: vi.fn(),
    },
  } as unknown as CommandContext;
});

describe("the review run spawn hands its brief to session spawn as --brief or --brief-file", () => {
  it("passes a brief under the limit inline, as briefArgs returns it", async () => {
    vi.mocked(briefArgs).mockResolvedValue(["--brief", "BRIEF"]);

    const ports = await sessionReviewPorts(context);
    await ports.spawn("pr42-reviewer", "BRIEF");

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

  it("spawns a 200000-byte brief with --brief-file and never puts the brief on argv", async () => {
    const brief = "x".repeat(200_000);
    vi.mocked(briefArgs).mockResolvedValue(["--brief-file", FILE]);

    const ports = await sessionReviewPorts(context);
    await ports.spawn("pr42-reviewer", brief);

    expect(briefArgs).toHaveBeenCalledExactlyOnceWith(
      context.deps.fs,
      ROOT,
      "pr42-reviewer",
      brief,
    );
    const [, args] = run.mock.calls[0] as [string, string[], unknown];
    expect(args).toEqual(
      expect.arrayContaining(["--brief-file", FILE, "--no-wait"]),
    );
    expect(args).not.toContain("--brief");
    expect(args).not.toContain(brief);
  });
});
