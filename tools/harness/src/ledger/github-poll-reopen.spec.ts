import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeClock,
  fakeFileSystem,
  fakeLedger,
  fakeRunner,
  recordsEverything,
} from "./ledger-support.js";
import {
  REOPEN_CALLS,
  REOPEN_EVENT,
  answerGh,
  heldLock,
  known,
  type Gh,
} from "./github-poll-support.js";
import { acquire } from "./poll-lock.js";
import { isTimestamp } from "./schema.js";
import { readyEvents } from "./github-poll-ready.js";
import { pollGithub } from "./github-poll.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test. The poll's same-domain helpers with behaviour are mocked (ADR 0098); its constant stays real.
vi.mock("./poll-lock.js", () => ({ acquire: vi.fn() }));
vi.mock("./schema.js", () => ({ isTimestamp: vi.fn() }));
vi.mock("./github-poll-ready.js", () => ({ readyEvents: vi.fn() }));
vi.mock("./github-rate.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  rateLimited: vi.fn(),
}));

const REPO = "corekraft/kore";

/** One poll over fakes, whose ledger already holds the given events. */
function setup(gh: Gh, held: ReturnType<typeof known>[] = []) {
  const runner = fakeRunner();
  answerGh(runner, gh);
  const { ledger, list, record } = fakeLedger();
  list.mockResolvedValue({ events: held, skipped: 0 });
  recordsEverything(record);
  const poll = () =>
    pollGithub({
      ledger,
      runner,
      clock: fakeClock(),
      fs: fakeFileSystem(),
      repo: REPO,
    });
  return { record, poll };
}

beforeEach(() => {
  vi.mocked(isTimestamp).mockReturnValue(true);
  vi.mocked(acquire).mockResolvedValue(heldLock());
  vi.mocked(readyEvents).mockResolvedValue({ events: [] });
});

describe("pollGithub: an issue reopen", () => {
  it("records a reopen as issue.reopened, naming its issue, under GitHub's event id", async () => {
    const { record, poll } = setup({ events: REOPEN_EVENT });
    await poll();
    expect(record.mock.calls).toEqual(REOPEN_CALLS);
  });

  it("records nothing again for a reopen the ledger already holds, so re-polling adds no duplicate", async () => {
    const { record, poll } = setup({ events: REOPEN_EVENT }, [
      known("github:issue.reopened:9", "2026-01-09T00:00:00Z"),
    ]);
    expect(await poll()).toEqual({ ok: true, recorded: 0, events: [] });
    expect(record).not.toHaveBeenCalled();
  });
});
