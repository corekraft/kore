import { describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import type {
  ReturnNotice,
  SeriesInput,
  StageClockTicket,
} from "../flag/index.js";
import { followFlag } from "./flag-app-follow-flag.js";
import type { FollowDeps } from "./flag-app-follow-flag.js";
import { actionLineOf } from "./flag-app-follow-return.js";
import type { FlagState } from "./flag-app-follow-state.js";

type Stored = { url: string; body: string };

const NOW = "2026-12-19T12:00:00.000Z";
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const ROLLOUT_TICKET = 7;
const REVISION = 41;
const RECORD_ID = 12;
const MARKER = "would-return: checkout cart 2";
const FAILED: SeriesInput = { flag: "cart", stage: 2, result: "failed" };
const PASSED: SeriesInput = { flag: "cart", stage: 2, result: "passed" };
const ABSENT: SeriesInput = { flag: "cart", stage: 2, result: "absent" };

function before(ms: number): string {
  return new Date(Date.parse(NOW) - ms).toISOString();
}

function stateOf(overrides: Partial<FlagState> = {}): FlagState {
  return {
    flag: "cart",
    stage: 2,
    revision: REVISION,
    clock_starts_at: null,
    ...overrides,
  };
}

function noticeOf(openedAt: string): ReturnNotice {
  return { flag: "cart", stage: 2, record_id: RECORD_ID, opened_at: openedAt };
}

function returnGhStub(stored: Stored[] = []) {
  return {
    listComments: vi.fn(async (_ticket: number) => [...stored]),
    createComment: vi.fn(async (_ticket: number, body: string) => {
      const comment = {
        url: `https://github.com/corekraft/kore/issues/7#issuecomment-${stored.length + 1}`,
        body,
      };
      stored.push(comment);
      return comment;
    }),
  };
}

function ticketGhStub(open: StageClockTicket[] = []) {
  return {
    listOpenTickets: vi.fn(async () => [...open]),
    createTicket: vi.fn(async () => {
      const ticket = {
        number: open.length + 100,
        url: `https://github.com/corekraft/kore/issues/${open.length + 100}`,
      };
      open.push(ticket);
      return ticket;
    }),
  };
}

type Stubs = {
  returnGh: ReturnType<typeof returnGhStub>;
  ticketGh: ReturnType<typeof ticketGhStub>;
};
type TestDeps = FollowDeps &
  Stubs & { runReturn: Mock<FollowDeps["runReturn"]> };

function depsOf(overrides: Partial<Stubs> = {}, exitCode = 0): TestDeps {
  return {
    app: "checkout",
    rolloutTicket: ROLLOUT_TICKET,
    now: NOW,
    runReturn: vi.fn<FollowDeps["runReturn"]>(async () => exitCode),
    returnGh: returnGhStub(),
    ticketGh: ticketGhStub(),
    ...overrides,
  };
}

describe("followFlag would return", () => {
  it("writes one would return comment for a failed series and none on a repeat", async () => {
    const stored: Stored[] = [];
    const deps = depsOf({ returnGh: returnGhStub(stored) });

    const first = await followFlag(stateOf(), undefined, FAILED, deps);
    const repeat = await followFlag(stateOf(), undefined, FAILED, deps);

    expect(stored).toHaveLength(1);
    expect(stored[0]?.body).toContain(MARKER);
    expect(first).toEqual([
      {
        kind: "would-return",
        flag: "cart",
        stage: 2,
        url: stored[0]?.url,
      },
    ]);
    expect(repeat).toHaveLength(1);
    expect(actionLineOf(repeat[0]!)).toContain('"result":"present"');
  });

  it("gives the present result for a failed series with a marker on the ticket", async () => {
    const stored = [
      { url: "https://example.test/c", body: `x\n\n${MARKER}\n` },
    ];
    const deps = depsOf({ returnGh: returnGhStub(stored) });

    const actions = await followFlag(stateOf(), undefined, FAILED, deps);

    expect(actions).toEqual([
      { kind: "would-return", flag: "cart", stage: 2, url: undefined },
    ]);
    expect(actionLineOf(actions[0]!)).toContain('"result":"present"');
    expect(stored).toHaveLength(1);
  });

  it.each([
    ["passed", PASSED],
    ["absent", ABSENT],
  ])("gives no would return action for a %s series", async (_name, series) => {
    const stored: Stored[] = [];
    const deps = depsOf({ returnGh: returnGhStub(stored) });

    const actions = await followFlag(stateOf(), undefined, series, deps);

    expect(actions).toEqual([]);
    expect(stored).toEqual([]);
  });
});

describe("followFlag stage clock", () => {
  it("opens one ticket for a clock 7 days old and none on a repeat", async () => {
    const open: StageClockTicket[] = [];
    const deps = depsOf({ ticketGh: ticketGhStub(open) });
    const state = stateOf({ clock_starts_at: before(7 * DAY_MS) });

    const first = await followFlag(state, undefined, ABSENT, deps);
    const repeat = await followFlag(state, undefined, ABSENT, deps);

    expect(open).toHaveLength(1);
    expect(first).toEqual([
      { kind: "stage-clock", flag: "cart", stage: 2, url: open[0]?.url },
    ]);
    expect(repeat).toEqual([
      { kind: "stage-clock", flag: "cart", stage: 2, url: undefined },
    ]);
  });

  it("takes the age from the clock of the flag and not from the notice", async () => {
    const young = depsOf({}, 1);
    const old = depsOf({}, 1);
    const longAgo = noticeOf(before(30 * DAY_MS));
    const justNow = noticeOf(before(HOUR_MS));

    await followFlag(
      stateOf({ clock_starts_at: before(DAY_MS) }),
      longAgo,
      ABSENT,
      young,
    );
    await followFlag(
      stateOf({ clock_starts_at: before(7 * DAY_MS) }),
      justNow,
      ABSENT,
      old,
    );

    expect(young.ticketGh.createTicket).not.toHaveBeenCalled();
    expect(old.ticketGh.createTicket).toHaveBeenCalledTimes(1);
  });

  it("opens no ticket for a clock 6 days old but still gives the action", async () => {
    const deps = depsOf();
    const state = stateOf({ clock_starts_at: before(6 * DAY_MS) });

    const actions = await followFlag(state, undefined, ABSENT, deps);

    expect(deps.ticketGh.createTicket).not.toHaveBeenCalled();
    expect(actions).toEqual([
      { kind: "stage-clock", flag: "cart", stage: 2, url: undefined },
    ]);
  });
});

describe("followFlag without a stage clock", () => {
  it("makes no call for a flag with a null clock", async () => {
    const deps = depsOf();

    const actions = await followFlag(stateOf(), undefined, ABSENT, deps);

    expect(deps.ticketGh.listOpenTickets).not.toHaveBeenCalled();
    expect(deps.ticketGh.createTicket).not.toHaveBeenCalled();
    expect(actions).toEqual([]);
  });

  it.each([0, 4, 5])(
    "makes no call for a flag at stage %i with a clock 30 days old",
    async (stage) => {
      const deps = depsOf();
      const state = stateOf({ stage, clock_starts_at: before(30 * DAY_MS) });

      const actions = await followFlag(state, undefined, ABSENT, deps);

      expect(deps.ticketGh.listOpenTickets).not.toHaveBeenCalled();
      expect(deps.ticketGh.createTicket).not.toHaveBeenCalled();
      expect(actions).toEqual([]);
    },
  );
});

describe("followFlag return", () => {
  it("calls runReturn once for an open notice and gives one return action", async () => {
    const deps = depsOf();

    const actions = await followFlag(
      stateOf(),
      noticeOf(before(HOUR_MS / 2)),
      ABSENT,
      deps,
    );

    expect(deps.runReturn).toHaveBeenCalledTimes(1);
    expect(deps.runReturn).toHaveBeenCalledWith({
      app: "checkout",
      flag: "cart",
      reason: "open return notice",
      "base-revision": REVISION,
      "to-stage": 1,
      "stage-record-id": RECORD_ID,
    });
    expect(actions).toEqual([
      {
        kind: "return",
        flag: "cart",
        stage: 2,
        outcome: { status: "returned", overdue: false },
      },
    ]);
  });

  it("gives a return-failed outcome and still gives the other actions", async () => {
    const deps = depsOf({}, 1);
    const state = stateOf({ clock_starts_at: before(7 * DAY_MS) });

    const actions = await followFlag(
      state,
      noticeOf(before(2 * HOUR_MS)),
      FAILED,
      deps,
    );

    expect(actions.map((action) => action.kind)).toEqual([
      "return",
      "would-return",
      "stage-clock",
    ]);
    expect(actions[0]).toEqual({
      kind: "return",
      flag: "cart",
      stage: 2,
      outcome: { status: "return-failed", exitCode: 1, overdue: true },
    });
    expect(deps.ticketGh.createTicket).toHaveBeenCalledTimes(1);
  });

  it("opens no stage clock ticket after a returned outcome", async () => {
    const deps = depsOf();
    const state = stateOf({ clock_starts_at: before(30 * DAY_MS) });

    const actions = await followFlag(
      state,
      noticeOf(before(HOUR_MS / 2)),
      ABSENT,
      deps,
    );

    expect(deps.runReturn).toHaveBeenCalledTimes(1);
    expect(deps.ticketGh.listOpenTickets).not.toHaveBeenCalled();
    expect(deps.ticketGh.createTicket).not.toHaveBeenCalled();
    expect(actions.map((action) => action.kind)).toEqual(["return"]);
  });
});

describe("followFlag errors", () => {
  it("rejects with the error of a gh call that fails", async () => {
    const failure = new Error("gh could not list the comments");
    const returnGh = returnGhStub();
    returnGh.listComments.mockRejectedValue(failure);
    const deps = depsOf({ returnGh });

    await expect(followFlag(stateOf(), undefined, FAILED, deps)).rejects.toBe(
      failure,
    );
  });
});
