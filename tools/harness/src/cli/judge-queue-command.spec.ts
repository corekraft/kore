import { describe, expect, it, vi } from "vitest";
import { JudgeError, localFlagOn, runQueue } from "../judge/index.js";
import { contextWith } from "./command-support.js";
import { queueCommand } from "./judge-queue-command.js";
import { queuePorts } from "./judge-queue-ports.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../judge/index.js")>()),
  localFlagOn: vi.fn(),
  runQueue: vi.fn(),
}));
vi.mock("./judge-queue-ports.js", () => ({ queuePorts: vi.fn(() => ({})) }));

const ROOT = "/repo";
const FS = { marker: "fs" };
const HEAD = "a".repeat(40);
const REPORT = {
  liveJudges: 0,
  picked: { repo: "corekraft/kore", number: 7, head: HEAD },
  holds: [{ repo: "corekraft/undercurrent", number: 3, head: HEAD }],
};

function contextOf(json = false) {
  const stdout = vi.fn();
  const stderr = vi.fn();
  const context = contextWith(
    {
      root: vi.fn().mockResolvedValue(ROOT),
      fs: FS,
      stdout,
      stderr,
      runner: { run: vi.fn() },
      env: {},
    },
    {},
    json,
    undefined,
  );
  return { context, stdout, stderr };
}

const printedBy = (stdout: ReturnType<typeof vi.fn>) =>
  stdout.mock.calls.map((call) => String(call[0])).join("");

describe("the queue command refuses while the judge-queue flag is off", () => {
  it("names the flag, reads the local overlay of the checkout, and reads and posts nothing", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);
    const { context, stderr } = contextOf();

    expect(await queueCommand.run(context)).toBe(1);
    expect(localFlagOn).toHaveBeenCalledWith(FS, ROOT, "judge-queue");
    expect(queuePorts).not.toHaveBeenCalled();
    expect(runQueue).not.toHaveBeenCalled();
    expect(stderr.mock.calls[0]?.[0]).toContain("`judge-queue`");
    expect(stderr.mock.calls[0]?.[0]).toContain("reads and posts nothing");
  });
});

describe("the queue command runs one pass and prints what it picked and held", () => {
  it("prints the live judge count and picks nothing while a judge is live", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(runQueue).mockResolvedValue({
      ...REPORT,
      liveJudges: 1,
      picked: undefined,
    });
    const { context, stdout } = contextOf();

    expect(await queueCommand.run(context)).toBe(0);
    expect(printedBy(stdout)).toContain("live judges: 1");
    expect(printedBy(stdout)).toContain("picked: none");
  });

  it("prints the report as one JSON object with --json", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(runQueue).mockResolvedValue(REPORT);
    const { context, stdout } = contextOf(true);

    await queueCommand.run(context);

    expect(JSON.parse(printedBy(stdout))).toEqual(REPORT);
  });

  it("names the failure and exits 1 when GitHub or the terminal list cannot be read", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);
    vi.mocked(runQueue).mockRejectedValue(new JudgeError("gh failed: no auth"));
    const { context, stderr } = contextOf();

    expect(await queueCommand.run(context)).toBe(1);
    expect(stderr.mock.calls[0]?.[0]).toContain("gh failed: no auth");
  });
});
