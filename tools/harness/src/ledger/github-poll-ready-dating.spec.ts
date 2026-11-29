import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeClock,
  fakeFileSystem,
  fakeLedger,
  fakeRunner,
  recordsEverything,
} from "./ledger-support.js";
import {
  answerGh,
  blockedBy,
  closedBlocker,
  heldLock,
  labelled,
  readyIssue,
  readySearch,
  type Gh,
} from "./github-poll-support.js";
import { acquire } from "./poll-lock.js";
import { isTimestamp } from "./schema.js";
import { pollGithub } from "./github-poll.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./poll-lock.js", () => ({ acquire: vi.fn() }));
vi.mock("./schema.js", () => ({ isTimestamp: vi.fn() }));

const REPO = "corekraft/kore";

/** One poll over fakes, with nothing yet recorded in the ledger. */
function setup(gh: Gh) {
  const runner = fakeRunner();
  answerGh(runner, gh);
  const { ledger, list, record } = fakeLedger();
  list.mockResolvedValue({ events: [], skipped: 0 });
  recordsEverything(record);
  const fs = fakeFileSystem();
  const clock = fakeClock();
  const poll = () => pollGithub({ ledger, runner, clock, fs, repo: REPO });
  return { record, poll };
}

/** The occurredAt of each event a poll records. */
const datesOf = (record: ReturnType<typeof setup>["record"]) =>
  record.mock.calls.map((c) => c[0].occurredAt);

beforeEach(() => {
  vi.mocked(isTimestamp).mockReturnValue(true);
  vi.mocked(acquire).mockResolvedValue(heldLock());
});

describe("pollGithub: a readiness dated by its blockers", () => {
  it("dates a readiness by a blocker that closed after the label was set, and keeps the label's id", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [
        [
          blockedBy(12, "2026-01-06T00:00:00Z"),
          labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z"),
        ],
      ],
      blockers: [closedBlocker(12, "2026-01-09T00:00:00Z")],
    });
    await poll();
    expect(record.mock.calls).toEqual([
      [
        {
          id: "github:issue.ready:7:11",
          source: "github",
          kind: "issue.ready",
          occurredAt: "2026-01-09T00:00:00Z",
          number: 7,
        },
      ],
    ]);
  });

  it("dates a readiness by the label when every blocker closed before the label was set", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [
        [
          blockedBy(12, "2026-01-05T12:00:00Z"),
          labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z"),
        ],
      ],
      blockers: [closedBlocker(12, "2026-01-06T00:00:00Z")],
    });
    await poll();
    expect(datesOf(record)).toEqual(["2026-01-07T00:00:00Z"]);
  });

  it("dates a readiness by the latest close of several closed blockers", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [[labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z")]],
      blockers: [
        closedBlocker(12, "2026-01-08T00:00:00Z"),
        closedBlocker(13, "2026-01-09T00:00:00Z"),
      ],
    });
    await poll();
    expect(datesOf(record)).toEqual(["2026-01-09T00:00:00Z"]);
  });
});

describe("pollGithub: a blocker list it cannot read", () => {
  it("refuses a blocker list it cannot read, rather than date the readiness without it", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [[labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z")]],
      blockers: "nope",
    });
    expect(await poll()).toEqual({
      ok: false,
      message:
        "gh issue 7 blockers did not print JSON; the gh version may have changed its output.",
    });
    expect(record).not.toHaveBeenCalled();
  });

  it("refuses a blocker list that fills a page, since a later blocker may hold the latest close", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [[labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z")]],
      blockers: Array.from({ length: 100 }, (_, i) =>
        closedBlocker(100 + i, "2026-01-06T00:00:00Z"),
      ),
    });
    expect(await poll()).toEqual({
      ok: false,
      message:
        "gh issue 7 blockers has 100 or more entries, so the latest close may be missing; raise BLOCKERS_PAGE in github-poll-ready.ts.",
    });
    expect(record).not.toHaveBeenCalled();
  });
});
