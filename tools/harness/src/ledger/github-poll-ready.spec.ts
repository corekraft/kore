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
  heldLock,
  known,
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

/** One poll over fakes; `held` lists the ids the ledger already holds. */
function setup(gh: Gh, held: ReturnType<typeof known>[] = []) {
  const runner = fakeRunner();
  answerGh(runner, gh);
  const { ledger, list, record } = fakeLedger();
  list.mockResolvedValue({ events: held, skipped: 0 });
  recordsEverything(record);
  const fs = fakeFileSystem();
  const clock = fakeClock();
  const poll = () => pollGithub({ ledger, runner, clock, fs, repo: REPO });
  return { runner, record, poll };
}

/** The issue timelines that were read, one call per page. */
const timelineReads = (runner: ReturnType<typeof fakeRunner>) =>
  runner.run.mock.calls.filter((c) => c[1].join(" ").includes("/timeline"));

/** A full timeline page of events that change no readiness. */
const fullPage = () =>
  Array.from({ length: 100 }, (_, i) => ({
    id: 1000 + i,
    event: "commented",
    created_at: "2026-01-06T00:00:00Z",
  }));

const READY_AT_11 = "github:issue.ready:7:11";

beforeEach(() => {
  vi.mocked(isTimestamp).mockReturnValue(true);
  vi.mocked(acquire).mockResolvedValue(heldLock());
});

describe("pollGithub: when an issue becomes ready", () => {
  it("records one issue.ready for a ready-for-agent issue with no open blocker, keyed by the label that made it ready", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [[labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z")]],
    });
    await poll();
    expect(record.mock.calls).toEqual([
      [
        {
          id: READY_AT_11,
          source: "github",
          kind: "issue.ready",
          occurredAt: "2026-01-07T00:00:00Z",
          number: 7,
        },
      ],
    ]);
  });

  it("records nothing again on a re-poll, since the ledger already holds that readiness", async () => {
    const held = [known(READY_AT_11, "2026-01-07T00:00:00Z")];
    const { record, poll } = setup(
      {
        ready: readySearch(readyIssue(7)),
        timeline: [[labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z")]],
      },
      held,
    );
    expect(await poll()).toEqual({ ok: true, recorded: 0, events: [] });
    expect(record).not.toHaveBeenCalled();
  });

  it("emits nothing for an issue with an open blocker, and reads no timeline for it", async () => {
    const { runner, record, poll } = setup({
      ready: readySearch(readyIssue(7, 1)),
      timeline: [[labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z")]],
    });
    await poll();
    expect(record).not.toHaveBeenCalled();
    expect(timelineReads(runner)).toHaveLength(0);
  });

  it("emits nothing when no open issue carries ready-for-agent", async () => {
    const { runner, record, poll } = setup({});
    await poll();
    expect(record).not.toHaveBeenCalled();
    expect(timelineReads(runner)).toHaveLength(0);
  });
});

describe("pollGithub: a readiness after a re-block", () => {
  it("gives a readiness that follows a re-block a new id, so the earlier one stays recorded", async () => {
    const held = [known(READY_AT_11, "2026-01-07T00:00:00Z")];
    const { record, poll } = setup(
      {
        ready: readySearch(readyIssue(7)),
        timeline: [
          [
            labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z"),
            blockedBy(12, "2026-01-09T00:00:00Z"),
          ],
        ],
      },
      held,
    );
    await poll();
    expect(record.mock.calls).toEqual([
      [
        {
          id: "github:issue.ready:7:12",
          source: "github",
          kind: "issue.ready",
          occurredAt: "2026-01-09T00:00:00Z",
          number: 7,
        },
      ],
    ]);
  });

  it("keys a readiness that came when a blocker closed on the last blocker link, when no ledger event holds one", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [
        [
          labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z"),
          blockedBy(12, "2026-01-09T00:00:00Z"),
        ],
      ],
    });
    await poll();
    expect(record.mock.calls.map((c) => c[0].id)).toEqual([
      "github:issue.ready:7:12",
    ]);
  });

  it("keys on the ready-for-agent label, not on a later label", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [
        [
          labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z"),
          labelled(13, "plan-18", "2026-01-08T00:00:00Z"),
        ],
      ],
    });
    await poll();
    expect(record.mock.calls.map((c) => c[0].id)).toEqual([READY_AT_11]);
  });
});

describe("pollGithub: a readiness it cannot read", () => {
  it("reads every timeline page, so a readiness on a later page still counts", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [
        fullPage(),
        [labelled(11, "ready-for-agent", "2026-01-07T00:00:00Z")],
      ],
    });
    await poll();
    expect(record.mock.calls.map((c) => c[0].id)).toEqual([READY_AT_11]);
  });

  it("refuses a timeline that runs past the pages it reads, rather than guess its readiness", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: Array.from({ length: 10 }, () => fullPage()),
    });
    expect(await poll()).toEqual({
      ok: false,
      message:
        "gh issue 7 timeline has more than 1000 events, so its readiness may be missing; raise MAX_TIMELINE_PAGES in github-poll-ready.ts.",
    });
    expect(record).not.toHaveBeenCalled();
  });

  it("names the ready-for-agent search when it does not print JSON", async () => {
    const { poll } = setup({ ready: "nope" });
    expect(await poll()).toEqual({
      ok: false,
      message:
        "gh ready-for-agent search did not print JSON; the gh version may have changed its output.",
    });
  });

  it("refuses a ready-for-agent search with more issues than one page holds", async () => {
    const { record, poll } = setup({
      ready: {
        data: {
          search: {
            pageInfo: { hasNextPage: true, endCursor: "next" },
            nodes: [readyIssue(7)],
          },
        },
      },
    });
    expect(await poll()).toEqual({
      ok: false,
      message:
        "The ready-for-agent search has more open issues than one page holds, so some may be missing; raise READY_PAGE in github-poll-ready.ts.",
    });
    expect(record).not.toHaveBeenCalled();
  });
});

describe("pollGithub: the edges of a readiness", () => {
  it("keys an issue with no ready-for-agent event on its timeline by when it opened", async () => {
    const { record, poll } = setup({
      ready: readySearch(readyIssue(7)),
      timeline: [[]],
    });
    await poll();
    expect(record.mock.calls).toEqual([
      [
        {
          id: "github:issue.ready:7:created",
          source: "github",
          kind: "issue.ready",
          occurredAt: "2026-01-05T00:00:00Z",
          number: 7,
        },
      ],
    ]);
  });

  it("refuses a search that does not say how many blockers an issue has", async () => {
    const { poll } = setup({
      ready: readySearch({ number: 7, createdAt: "2026-01-05T00:00:00Z" }),
    });
    expect(await poll()).toEqual({
      ok: false,
      message:
        "gh ready-for-agent search did not print the issue search the poll reads; the gh version may have changed its output.",
    });
  });
});
