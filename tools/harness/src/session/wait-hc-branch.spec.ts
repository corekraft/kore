import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FakeTerminals,
  type Status,
  type Terminal,
} from "../terminal/index.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
  type FakeRegistry,
} from "./deps-support.js";
import type { SessionRecord } from "./registry.js";
import { readReport, reportPath, type Report } from "./report-file.js";
import { waitForReport } from "./wait-hc.js";

vi.mock("./backend.js");
vi.mock("./report-file.js");

const WORKTREE = "/repo/.claude/worktrees/writer";
const BRANCH = "branch-bbbbbbbbbbbb-reviewer";
const BRANCH_REPORT = `${WORKTREE}/.kore/report/${BRANCH}.json`;
const VERDICT = "Clean.\nVERDICT: none\nEND VERDICT";
const TIMEOUT_MS = 60_000;
const RECORD: SessionRecord = {
  version: 1,
  backend: "hc",
  terminal: "t2",
  name: BRANCH,
  paneId: "t2",
  model: "claude-sonnet-5-5",
  role: "principles-review",
  effort: "medium",
  createdAt: "2026-01-02T03:04:05.000Z",
};
const DONE: Report = {
  seq: 1,
  outcome: "done",
  summary: VERDICT,
  at: "2026-01-02T03:04:05.000Z",
};

let deps: FakeDeps;
let registry: FakeRegistry;
let terminals: FakeTerminals;
let pane: Terminal;
let reportWritten: boolean;

function view(status: Status, turn: number): Terminal {
  return {
    id: "t2",
    state: "live",
    labels: {},
    cwd: WORKTREE,
    status,
    turn,
  };
}

function waitForBranch() {
  return waitForReport(
    deps,
    terminals,
    asRegistry(registry),
    RECORD,
    TIMEOUT_MS,
  );
}

beforeEach(async () => {
  deps = fakeDeps();
  registry = fakeRegistry();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["sh"], cwd: "/repo" });
  await terminals.run({
    argv: ["claude"],
    cwd: WORKTREE,
    name: BRANCH,
    parent: "t1",
  });
  reportWritten = false;
  pane = view("idle", 0);
  vi.spyOn(terminals, "get").mockImplementation(async () => pane);
  vi.mocked(reportPath).mockImplementation(
    (cwd, name) => `${cwd}/.kore/report/${name}.json`,
  );
  vi.mocked(readReport).mockImplementation(async (_fs, path) =>
    path === BRANCH_REPORT && reportWritten ? DONE : undefined,
  );
});

describe("a branch reviewer whose report lands after an early wait settles with its verdict", () => {
  it("settles done when the wait ends at turn 0 before the reviewer has reported", async () => {
    const waitSpy = vi
      .spyOn(terminals, "wait")
      .mockImplementationOnce(async () => ({ finished: [pane] }))
      .mockImplementationOnce(async () => {
        reportWritten = true;
        pane = view("idle", 1);
        return { finished: [pane] };
      });

    expect(await waitForBranch()).toStrictEqual({
      name: BRANCH,
      model: "claude-sonnet-5-5",
      outcome: "done",
      summary: VERDICT,
      seq: 1,
    });
    expect(waitSpy).toHaveBeenCalledTimes(2);
  });

  it("settles done when the wait ends while the reviewer is working mid tool call", async () => {
    pane = view("working", 1);
    const waitSpy = vi
      .spyOn(terminals, "wait")
      .mockImplementationOnce(async () => ({ finished: [pane] }))
      .mockImplementationOnce(async () => {
        reportWritten = true;
        pane = view("idle", 2);
        return { finished: [pane] };
      });

    expect(await waitForBranch()).toStrictEqual({
      name: BRANCH,
      model: "claude-sonnet-5-5",
      outcome: "done",
      summary: VERDICT,
      seq: 1,
    });
    expect(waitSpy).toHaveBeenCalledTimes(2);
  });
});
