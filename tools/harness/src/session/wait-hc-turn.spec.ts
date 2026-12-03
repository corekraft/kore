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
import { readReport, reportPath } from "./report-file.js";
import { waitForReport } from "./wait-hc.js";

vi.mock("./backend.js");
vi.mock("./report-file.js");

const RECORD: SessionRecord = {
  version: 1,
  backend: "hc",
  terminal: "t2",
  name: "pr3153-reviewer",
  paneId: "t2",
  model: "claude-sonnet-5-5",
  role: "principles-review",
  effort: "medium",
  createdAt: "2026-01-02T03:04:05.000Z",
};
const REPORT = "/work/reviewer/.kore/report/pr3153-reviewer.json";
const TIMEOUT_MS = 60_000;
const STOPPED_SUMMARY = `stopped without a report\nchecked ${REPORT} for a report newer than seq 0: there is none`;

let deps: FakeDeps;
let registry: FakeRegistry;
let terminals: FakeTerminals;
let pane: Terminal;

function view(status: Status, turn: number): Terminal {
  return {
    id: "t2",
    state: "live",
    labels: {},
    cwd: "/work/reviewer",
    status,
    turn,
  };
}

function waitFor() {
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
  await terminals.run({ argv: ["sh"], cwd: "/main" });
  await terminals.run({
    argv: ["claude"],
    cwd: "/work/reviewer",
    name: "pr3153-reviewer",
    parent: "t1",
  });
  pane = view("idle", 0);
  vi.spyOn(terminals, "get").mockImplementation(async () => pane);
  vi.mocked(reportPath).mockReturnValue(REPORT);
  vi.mocked(readReport).mockResolvedValue(undefined);
});

describe("waitForReport judges a stop by the turn or the process, never by an ended wait alone", () => {
  it("keeps waiting when the pane is idle at turn 0, before its first turn starts", async () => {
    const waitSpy = vi
      .spyOn(terminals, "wait")
      .mockImplementationOnce(async () => ({ finished: [pane] }))
      .mockImplementationOnce(async () => {
        pane = view("idle", 1);
        return { finished: [pane] };
      });

    expect(await waitFor()).toStrictEqual({
      name: "pr3153-reviewer",
      model: "claude-sonnet-5-5",
      outcome: "blocked",
      summary: STOPPED_SUMMARY,
    });
    expect(waitSpy).toHaveBeenCalledTimes(2);
  });

  it("keeps waiting when an ended wait finds the pane still working mid tool call", async () => {
    pane = view("working", 1);
    const waitSpy = vi
      .spyOn(terminals, "wait")
      .mockImplementationOnce(async () => ({ finished: [pane] }))
      .mockImplementationOnce(async () => {
        pane = view("idle", 2);
        return { finished: [pane] };
      });

    expect(await waitFor()).toStrictEqual({
      name: "pr3153-reviewer",
      model: "claude-sonnet-5-5",
      outcome: "blocked",
      summary: STOPPED_SUMMARY,
    });
    expect(waitSpy).toHaveBeenCalledTimes(2);
  });

  it("judges the pane stopped at once when its ended turn is over and it wrote no report", async () => {
    pane = view("idle", 1);
    const waitSpy = vi
      .spyOn(terminals, "wait")
      .mockImplementationOnce(async () => ({ finished: [pane] }));

    expect(await waitFor()).toStrictEqual({
      name: "pr3153-reviewer",
      model: "claude-sonnet-5-5",
      outcome: "blocked",
      summary: STOPPED_SUMMARY,
    });
    expect(waitSpy).toHaveBeenCalledTimes(1);
  });

  it("judges the pane stopped at once when its process has exited", async () => {
    pane = { ...view("working", 1), state: "finished" };
    const waitSpy = vi
      .spyOn(terminals, "wait")
      .mockImplementationOnce(async () => ({ finished: [pane] }));

    expect(await waitFor()).toStrictEqual({
      name: "pr3153-reviewer",
      model: "claude-sonnet-5-5",
      outcome: "blocked",
      summary: STOPPED_SUMMARY,
    });
    expect(waitSpy).toHaveBeenCalledTimes(1);
  });
});
