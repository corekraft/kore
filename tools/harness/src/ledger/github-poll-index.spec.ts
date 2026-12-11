import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PATH,
  fakeClock,
  fakeFileSystem,
  fakeLedger,
  fakeRunner,
  indexOf,
  recordsEverything,
} from "./ledger-support.js";
import { ISSUE, answerGh, heldLock, known } from "./github-poll-support.js";
import { acquire } from "./poll-lock.js";
import { isTimestamp } from "./schema.js";
import { readyEvents } from "./github-poll-ready.js";
import { readPollCursor } from "./poll-cursor.js";
import { pollIndexOf } from "./poll-index.js";
import { pollGithub } from "./github-poll.js";

vi.mock("./poll-index.js", () => ({ pollIndexOf: vi.fn() }));
vi.mock("./poll-lock.js", () => ({ acquire: vi.fn() }));
vi.mock("./schema.js", () => ({ isTimestamp: vi.fn() }));
vi.mock("./github-poll-ready.js", () => ({ readyEvents: vi.fn() }));
vi.mock("./poll-cursor.js", () => ({
  readPollCursor: vi.fn(),
  writePollCursor: vi.fn(),
}));

function setup() {
  const runner = fakeRunner();
  answerGh(runner, { issues: [ISSUE] });
  const fake = fakeLedger();
  recordsEverything(fake.record);
  const fs = fakeFileSystem();
  const clock = fakeClock();
  const poll = () =>
    pollGithub({
      ledger: fake.ledger,
      runner,
      clock,
      fs,
      repo: "corekraft/kore",
    });
  return { fake, fs, clock, poll };
}

beforeEach(() => {
  vi.mocked(isTimestamp).mockReturnValue(true);
  vi.mocked(acquire).mockResolvedValue(heldLock());
  vi.mocked(readyEvents).mockResolvedValue({ events: [] });
  vi.mocked(readPollCursor).mockResolvedValue({});
  vi.mocked(pollIndexOf).mockResolvedValue(indexOf([]));
});

describe("pollGithub: what it reads of the ledger", () => {
  it("asks the ledger's index once, and never lists every event", async () => {
    const { fake, fs, clock, poll } = setup();

    await poll();

    expect(pollIndexOf).toHaveBeenCalledTimes(1);
    expect(pollIndexOf).toHaveBeenCalledWith(fake.ledger, fs, clock);
    expect(fake.list).not.toHaveBeenCalled();
    expect(fake.ledger.path).toBe(PATH);
  });

  it("skips an event whose id the index holds when GitHub lists it again", async () => {
    const { fake, poll } = setup();
    vi.mocked(pollIndexOf).mockResolvedValue(
      indexOf([known("github:issue.opened:7", "2026-01-05T00:00:00Z")]),
    );

    await poll();

    const ids = fake.record.mock.calls.map((c) => c[0].id);
    expect(ids).not.toContain("github:issue.opened:7");
    expect(ids).toContain("github:issue.closed:7");
  });
});
