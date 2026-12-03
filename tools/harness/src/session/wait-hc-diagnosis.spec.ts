import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeTerminals } from "../terminal/index.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
} from "./deps-support.js";
import type { SessionRecord } from "./registry.js";
import { readReport, reportPath, type Report } from "./report-file.js";
import { readSettledOnce, waitForReport } from "./wait-hc.js";

vi.mock("./backend.js");
vi.mock("./report-file.js");

const AT = "2026-01-02T03:04:05.000Z";
const RECORD: SessionRecord = {
  version: 1,
  backend: "hc",
  terminal: "t2",
  name: "pr3080-reviewer",
  paneId: "t2",
  model: "claude-sonnet-5-5",
  role: "principles-review",
  effort: "medium",
  createdAt: AT,
};
const REPORT = "/work/reviewer/.kore/report/pr3080-reviewer.json";
const TIMEOUT_MS = 60_000;
const NONE_THERE = `stopped without a report\nchecked ${REPORT} for a report newer than seq 0: there is none`;
const NOT_NEWER = `stopped without a report\nchecked ${REPORT} for a report newer than seq 2: it holds seq 2, which is not newer`;

let deps: FakeDeps;
let registry: ReturnType<typeof fakeRegistry>;
let terminals: FakeTerminals;
let onDisk: Report | undefined;

function waitFor(record: SessionRecord = RECORD) {
  return waitForReport(
    deps,
    terminals,
    asRegistry(registry),
    record,
    TIMEOUT_MS,
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  deps = fakeDeps();
  registry = fakeRegistry();
  terminals = new FakeTerminals();
  await terminals.run({ argv: ["claude"], cwd: "/main" });
  await terminals.run({
    argv: ["claude"],
    cwd: "/work/reviewer",
    name: "pr3080-reviewer",
    parent: "t1",
  });
  onDisk = undefined;
  vi.mocked(reportPath).mockReturnValue(REPORT);
  vi.mocked(readReport).mockImplementation(async () => onDisk);
});

describe("a session that stops without a report names the report it looked for", () => {
  it("records the path it checked and the seq floor when no report is there", async () => {
    terminals.finish("t2", 0);

    expect(await waitFor()).toStrictEqual({
      name: "pr3080-reviewer",
      model: "claude-sonnet-5-5",
      outcome: "blocked",
      summary: NONE_THERE,
    });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...RECORD,
      result: { outcome: "blocked", summary: NONE_THERE, at: AT },
    });
  });

  it("says the report it found is not newer than the floor, and never settles done on it", async () => {
    onDisk = { seq: 2, outcome: "done", summary: "Old verdict.", at: AT };
    terminals.finish("t2", 0);

    expect(await waitFor({ ...RECORD, reportBaseline: 2 })).toStrictEqual({
      name: "pr3080-reviewer",
      model: "claude-sonnet-5-5",
      outcome: "blocked",
      summary: NOT_NEWER,
    });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...RECORD,
      reportBaseline: 2,
      result: { outcome: "blocked", summary: NOT_NEWER, at: AT },
    });
  });

  it("keeps the terminal's last lines in the answer but out of the stored summary", async () => {
    terminals.emit("t2", "Reviewed the diff.\n");
    terminals.finish("t2", 0);

    expect(await waitFor()).toMatchObject({
      summary: `${NONE_THERE}\nReviewed the diff.`,
    });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...RECORD,
      result: { outcome: "blocked", summary: NONE_THERE, at: AT },
    });
  });

  it("names the path and floor when a one-off read finds the terminal finished", async () => {
    terminals.finish("t2", 0);

    expect(
      await readSettledOnce(deps, terminals, asRegistry(registry), RECORD),
    ).toStrictEqual({
      name: "pr3080-reviewer",
      model: "claude-sonnet-5-5",
      outcome: "blocked",
      summary: NONE_THERE,
    });
    expect(registry.write).toHaveBeenCalledExactlyOnceWith({
      ...RECORD,
      result: { outcome: "blocked", summary: NONE_THERE, at: AT },
    });
  });
});
