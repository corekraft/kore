import { beforeEach, describe, expect, it, vi } from "vitest";
import { evidenceArguments } from "../evidence/index.js";
import { JudgeError } from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { evidenceOnActions } from "./pr-evidence-actions.js";
import { repoOf } from "./judge-shared.js";
import { writerLineOnBody } from "./pr-evidence-author-line.js";

vi.mock("../evidence/index.js", () => ({ evidenceArguments: vi.fn() }));
vi.mock("./judge-shared.js", () => ({ repoOf: vi.fn() }));
vi.mock("./pr-evidence-author-line.js", () => ({ writerLineOnBody: vi.fn() }));

type Reply = { code: number; stdout: string; stderr: string };
const ok = (stdout = ""): Reply => ({ code: 0, stdout, stderr: "" });
const NONCE = (1_000_000).toString(36);
const TITLE = `evidence PR 2192 ${NONCE}`;
const listed = (title = TITLE) =>
  ok(
    JSON.stringify([
      { databaseId: 7, displayTitle: "evidence PR 1 other" },
      { databaseId: 8, displayTitle: title },
    ]),
  );
const view = (status: string, conclusion = "") =>
  ok(
    JSON.stringify({
      status,
      conclusion,
      url: "https://github.com/corekraft/kore/actions/runs/8",
    }),
  );

function fixture(
  replies: Reply[],
  env: Record<string, string> = { KORE_ROLE: "writer", KORE_AGENT: "fix-x" },
  json = false,
) {
  const queue = [...replies];
  const run = vi.fn((): Promise<Reply> => {
    const next = queue.shift();
    return Promise.resolve(next ?? ok());
  });
  const stdout = vi.fn<(text: string) => void>();
  const sleep = vi.fn(() => Promise.resolve());
  const context = {
    json,
    options: {},
    deps: {
      runner: { run },
      root: () => Promise.resolve("/repo"),
      clock: { now: () => new Date(1_000_000), sleep },
      env,
      stdout,
    },
  } as unknown as CommandContext;
  return { context, run, stdout, sleep };
}

const ghCalls = (run: ReturnType<typeof fixture>["run"]) =>
  (run.mock.calls as unknown as [string, string[]][]).map(([, args]) =>
    args.slice(0, 2).join(" "),
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repoOf).mockResolvedValue("corekraft/kore");
  vi.mocked(evidenceArguments).mockReturnValue({ commands: ["x"], tests: [] });
  vi.mocked(writerLineOnBody).mockResolvedValue(undefined);
});

describe("evidenceOnActions adds a writer's author line before it dispatches the workflow", () => {
  it("writes the writer's line to the PR body before the workflow is dispatched", async () => {
    const { context, run } = fixture([
      ok(),
      listed(),
      view("completed", "success"),
    ]);

    await evidenceOnActions(context, 2192, { commands: ["x"], tests: [] });

    expect(writerLineOnBody).toHaveBeenCalledWith(context, 2192);
    expect(
      vi.mocked(writerLineOnBody).mock.invocationCallOrder[0],
    ).toBeLessThan(run.mock.invocationCallOrder[0] ?? 0);
  });

  it("adds no line and dispatches nothing when the arguments are refused", async () => {
    const { context, run } = fixture([]);

    await expect(
      evidenceOnActions(context, 2192, {
        commands: ["x".repeat(60_001)],
        tests: [],
      }),
    ).rejects.toThrow("The evidence arguments are");
    expect(writerLineOnBody).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("dispatches nothing when the line cannot be written, and names the reason", async () => {
    vi.mocked(writerLineOnBody).mockRejectedValue(
      new JudgeError("gh pr edit failed for PR #2192: forbidden."),
    );
    const { context, run } = fixture([]);

    await expect(
      evidenceOnActions(context, 2192, { commands: ["x"], tests: [] }),
    ).rejects.toThrow("gh pr edit failed for PR #2192: forbidden.");
    expect(run).not.toHaveBeenCalled();
  });
});

describe("evidenceOnActions starts the workflow on main and waits for it", () => {
  it("dispatches evidence.yml on main with the pull request, the checked list, a nonce and the sender, then reports a green run", async () => {
    const { context, run, stdout } = fixture([
      ok(),
      listed(),
      view("in_progress"),
      view("completed", "success"),
    ]);

    const code = await evidenceOnActions(context, 2192, {
      commands: ["npm test"],
      tests: ["npm run spec"],
      diagram: { text: "graph TD; A-->B" },
    });

    expect(code).toBe(0);
    const [command, args] = run.mock.calls[0] as unknown as [string, string[]];
    expect(command).toBe("gh");
    expect(args.slice(0, 8)).toEqual([
      "workflow",
      "run",
      "evidence.yml",
      "--repo",
      "corekraft/kore",
      "--ref",
      "main",
      "-f",
    ]);
    const inputs = args.filter((arg) => arg.includes("="));
    expect(inputs).toEqual([
      "pr=2192",
      `args=${JSON.stringify(["--run", "npm test", "--test", "npm run spec", "--diagram", "graph TD; A-->B"])}`,
      `nonce=${NONCE}`,
      "role=writer",
      "agent=fix-x",
    ]);
    expect(stdout).toHaveBeenCalledWith(
      "Evidence workflow run https://github.com/corekraft/kore/actions/runs/8 for PR #2192 concluded success.\n",
    );
  });

  it("exits 1 and names the run to read when the workflow fails, so a failed command is not read as a pass", async () => {
    const { context, stdout } = fixture([
      ok(),
      listed(),
      view("completed", "failure"),
    ]);

    const code = await evidenceOnActions(context, 2192, {
      commands: ["x"],
      tests: [],
    });

    expect(code).toBe(1);
    expect(stdout).toHaveBeenCalledWith(
      "Evidence workflow run https://github.com/corekraft/kore/actions/runs/8 for PR #2192 concluded failure. Read its log with `gh run view 8 --log-failed`.\n",
    );
  });

  it("prints the pull request, the run, its URL and its conclusion under --json", async () => {
    const { context, stdout } = fixture(
      [ok(), listed(), view("completed", "success")],
      {},
      true,
    );

    await evidenceOnActions(context, 2192, { commands: ["x"], tests: [] });

    expect(stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ pr: 2192, run: 8, url: "https://github.com/corekraft/kore/actions/runs/8", conclusion: "success" })}\n`,
    );
  });
});

describe("evidenceOnActions names the sender and waits through a run that is not done", () => {
  it("sends no sender when the environment names none, so the workflow writes the main session line", async () => {
    const { context, run } = fixture(
      [ok(), listed(), view("completed", "success")],
      {},
    );

    await evidenceOnActions(context, 2192, { commands: ["x"], tests: [] });

    const [, args] = run.mock.calls[0] as unknown as [string, string[]];
    expect(args).toContain("role=");
    expect(args).toContain("agent=");
  });

  it("looks again after a pause until its own run is listed, and until the run completes", async () => {
    const { context, run, sleep } = fixture([
      ok(),
      ok("[]"),
      listed(),
      view("queued"),
      view("completed", "success"),
    ]);

    await evidenceOnActions(context, 2192, { commands: ["x"], tests: [] });

    expect(ghCalls(run)).toEqual([
      "workflow run",
      "run list",
      "run list",
      "run view",
      "run view",
    ]);
    expect(sleep).toHaveBeenCalledTimes(2);
  });
});

describe("evidenceOnActions refuses before it starts anything", () => {
  it("refuses an argument list the workflow would refuse, and dispatches nothing", async () => {
    vi.mocked(evidenceArguments).mockImplementation(() => {
      throw new JudgeError("The evidence workflow accepts only --run.");
    });
    const { context, run } = fixture([]);

    await expect(
      evidenceOnActions(context, 2192, { commands: ["x"], tests: [] }),
    ).rejects.toThrow("The evidence workflow accepts only --run.");
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses arguments too large for one dispatch, naming the size and the fix", async () => {
    const { context, run } = fixture([]);

    await expect(
      evidenceOnActions(context, 2192, {
        commands: ["x".repeat(60_001)],
        tests: [],
      }),
    ).rejects.toThrow(
      /arguments are 60\d{3} characters.*at most 60000.*Shorten the diagram or the commands/,
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("names a failed dispatch with gh's reason and where to look", async () => {
    const { context } = fixture([
      { code: 1, stdout: "", stderr: "workflow not found" },
    ]);

    await expect(
      evidenceOnActions(context, 2192, { commands: ["x"], tests: [] }),
    ).rejects.toThrow(
      "gh workflow run evidence.yml failed: workflow not found. Check that evidence.yml is on main and that `gh auth status` can run workflows, then rerun.",
    );
  });

  it("says no run appeared, naming the nonce, when the run never lists", async () => {
    const { context } = fixture([
      ok(),
      ...Array.from({ length: 60 }, () => ok("[]")),
    ]);

    await expect(
      evidenceOnActions(context, 2192, { commands: ["x"], tests: [] }),
    ).rejects.toThrow(
      `No evidence workflow run named "${TITLE}" appeared within 10 minutes. Look at the runs of evidence.yml with \`gh run list --workflow evidence.yml\`, then rerun.`,
    );
  });
});
