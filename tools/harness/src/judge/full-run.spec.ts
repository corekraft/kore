import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { coverage } from "./full-run.js";
import { HEAD, runList, runView, view } from "./checks-support.js";

vi.mock("./full-run-args.js", () => ({
  FULL_JOB: "full",
  FULL_WORKFLOW: "full.yml",
  fullRunListArgs: (repo: string) => ["run", "list", "--repo", repo],
  viewArgs: (repo: string, run: number) => [
    "run",
    "view",
    String(run),
    "--repo",
    repo,
  ],
  ghCause: (stderr: string) => stderr.trim() || "no error text",
  typed: (args: string[]) => `\`gh ${args.join(" ")}\``,
  rerun: (pr: number) => `then rerun \`harness pr check ${pr}\`.`,
}));

const runner = { run: vi.fn<Runner["run"]>() };
const ROOT = "/repo";
const TARGET = { repo: "corekraft/kore", pr: 7 };
const RUN_URL = "https://github.com/corekraft/kore/actions/runs/777";
const GIVEN = [{ databaseId: 777, headSha: HEAD, url: RUN_URL }];
const WITH_RUNS = { ...TARGET, runs: GIVEN };
const FULL_JOB_GREEN = runView([{ name: "full", conclusion: "success" }]);

const listCalls = () =>
  runner.run.mock.calls.filter(([, args]) => args.includes("list"));

beforeEach(() => {
  runner.run.mockReset();
  runner.run.mockResolvedValue(runList([]));
});

describe("coverage given the full runs a read pass listed", () => {
  it("lists no full runs of its own when it is given them", async () => {
    runner.run.mockResolvedValueOnce(FULL_JOB_GREEN);
    expect(await coverage(runner, ROOT, WITH_RUNS, view())).toEqual({
      result: "pass",
    });
    expect(listCalls()).toHaveLength(0);
  });

  it("reads the same result from the runs it is given as from its own list", async () => {
    const failed = runView([{ name: "full", conclusion: "failure" }]);
    runner.run
      .mockResolvedValueOnce(runList([{ id: 777, headSha: HEAD }]))
      .mockResolvedValueOnce(failed);
    const listed = await coverage(runner, ROOT, TARGET, view());
    runner.run.mockResolvedValueOnce(failed);
    const given = await coverage(runner, ROOT, WITH_RUNS, view());
    expect(given).toEqual(listed);
  });

  it("reports no full run for a head that the runs it is given do not name, and lists none", async () => {
    const other = [{ databaseId: 5, headSha: "f".repeat(40), url: RUN_URL }];
    expect(
      await coverage(runner, ROOT, { ...TARGET, runs: other }, view()),
    ).toEqual({
      result: "missing",
      detail: expect.stringContaining("no full run for abc1234"),
    });
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("still lists its own full runs when it is given none, as the precheck does", async () => {
    runner.run.mockResolvedValueOnce(runList([]));
    await coverage(runner, ROOT, TARGET, view());
    expect(listCalls()).toHaveLength(1);
  });
});
