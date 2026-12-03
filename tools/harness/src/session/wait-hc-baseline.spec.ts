import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals } from "../terminal/index.js";
import {
  fakeDeps,
  fakeRegistry,
  asRegistry,
  type FakeDeps,
} from "./deps-support.js";
import type { SessionRecord } from "./registry.js";
import { readReport, reportPath, type Report } from "./report-file.js";
import { waitForReport } from "./wait-hc.js";

vi.mock("./backend.js");
vi.mock("./report-file.js");

const AT = "2026-01-02T03:04:05.000Z";
const RECORD: SessionRecord = {
  version: 1,
  backend: "hc",
  terminal: "t2",
  name: "pr2132-reviewer",
  paneId: "t2",
  model: "claude-sonnet-5-5",
  role: "principles-review",
  effort: "high",
  createdAt: AT,
};
const REPORT = "/work/reviewer/.kore/report/pr2132-reviewer.json";
const TIMEOUT_MS = 60_000;
const NOT_NEWER = `stopped without a report\nchecked ${REPORT} for a report newer than seq 1: it holds seq 1, which is not newer`;

let deps: FakeDeps;
let registry: ReturnType<typeof fakeRegistry>;
let terminals: FakeTerminals;
let onDisk: Report | undefined;

beforeEach(async () => {
  vi.clearAllMocks();
  deps = fakeDeps();
  registry = fakeRegistry();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["claude"], cwd: "/main" });
  await terminals.run({
    argv: ["claude"],
    cwd: "/work/reviewer",
    name: "pr2132-reviewer",
    parent: "t1",
  });
  onDisk = undefined;
  vi.mocked(reportPath).mockReturnValue(REPORT);
  vi.mocked(readReport).mockImplementation(async () => onDisk);
});

describe("waitForReport settles a new session only on a report newer than its baseline", () => {
  it("never reports done on the report that was there when the session started, and blocks it stopped without a report", async () => {
    onDisk = {
      seq: 1,
      outcome: "done",
      summary: "Reviewed the old head.",
      at: AT,
    };
    terminals.finish("t2", 0);

    expect(
      await waitForReport(
        deps,
        terminals,
        asRegistry(registry),
        { ...RECORD, reportBaseline: 1 },
        TIMEOUT_MS,
      ),
    ).toStrictEqual({
      name: "pr2132-reviewer",
      model: "claude-sonnet-5-5",
      outcome: "blocked",
      summary: NOT_NEWER,
    });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...RECORD,
      reportBaseline: 1,
      result: {
        outcome: "blocked",
        summary: NOT_NEWER,
        at: AT,
      },
    });
  });

  it("settles at once on a report whose seq is above the baseline, as done with that seq", async () => {
    onDisk = {
      seq: 2,
      outcome: "done",
      summary: "Reviewed the new head.",
      at: AT,
    };

    expect(
      await waitForReport(
        deps,
        terminals,
        asRegistry(registry),
        { ...RECORD, reportBaseline: 1 },
        TIMEOUT_MS,
      ),
    ).toStrictEqual({
      name: "pr2132-reviewer",
      model: "claude-sonnet-5-5",
      outcome: "done",
      summary: "Reviewed the new head.",
      seq: 2,
    });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...RECORD,
      reportBaseline: 1,
      reportSeq: 2,
      result: { outcome: "done", summary: "Reviewed the new head.", at: AT },
    });
  });
});
