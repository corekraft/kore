import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { pages } from "./github-gh.js";
import { BudgetSpent } from "./github-rate.js";
import { readSender, type Sender } from "../sender/index.js";
import { fromOverturns } from "./github-overturns.js";

// Factories, not automocks: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({
  asRecord: (value: unknown) =>
    typeof value === "object" && value !== null ? value : {},
  when: (value: unknown) => (typeof value === "string" ? value : undefined),
  pages: vi.fn(),
}));
vi.mock("./github-owner-actions.js", () => ({
  APPROVED_MARKER: "<!-- harness:auto-approved -->",
  REFUSED_MARKER: "<!-- harness:left-for-person -->",
}));
vi.mock("../sender/index.js", () => ({ readSender: vi.fn() }));
vi.mock("./github-verdicts.js", () => ({
  verdictEvents: vi.fn(() => []),
}));

const OWNER = "junners";
const REPO = "corekraft/kore";

/** Comment bodies, keyed so the mocked sender reader can answer for each. */
const DECISION = "decision body";
const PLAIN = "plain owner reply";
const ADVISOR: Sender = {
  command: "decision make",
  session: { role: "advisor", name: "advisor-862" },
};

/** One issue comment as GitHub lists it: an id, a body, a time and the owner's login. */
const comment = (id: number, body: string, at: string) =>
  ({ id, body, created_at: at, user: { login: OWNER } }) as Record<
    string,
    unknown
  >;

beforeEach(() => {
  vi.mocked(readSender).mockImplementation((body) =>
    body === DECISION ? ADVISOR : undefined,
  );
});

/** The overturn each issue's comments record: a decision, then the owner's reply with id 1000 + the issue. */
function answering(refuseAt = Infinity) {
  let calls = 0;
  vi.mocked(pages).mockReset();
  vi.mocked(pages).mockImplementation((_runner, what) => {
    calls += 1;
    if (calls >= refuseAt) {
      return Promise.reject(new BudgetSpent("overturns", refuseAt - 1));
    }
    const issue = Number(/issues\/(\d+)\//.exec(what)?.[1]);
    return Promise.resolve([
      comment(1, DECISION, "2026-11-16T10:00:00Z"),
      comment(1000 + issue, PLAIN, "2026-11-16T11:00:00Z"),
    ]);
  });
}

/** The issues whose comments were listed, in order. */
const listed = () =>
  vi
    .mocked(pages)
    .mock.calls.map((c) => Number(/issues\/(\d+)\//.exec(c[1])?.[1]));

const overturnOf = (issue: number) =>
  expect.objectContaining({
    id: `github:advisor.overturned:${1000 + issue}`,
    number: issue,
  }) as unknown;

describe("fromOverturns: one lap of the decided issues (#2517)", () => {
  it("reads each decided issue once, lowest number first, and finishes the lap when its share holds it", async () => {
    answering();

    expect(
      await fromOverturns({} as Runner, REPO, OWNER, [862, 7, 40]),
    ).toEqual({ events: [7, 40, 862].map(overturnOf) });
    expect(listed()).toEqual([7, 40, 862]);
  });

  it("resumes after the last issue the lap finished, and wraps round to it", async () => {
    answering();

    await fromOverturns({} as Runner, REPO, OWNER, [7, 40, 862], 40);

    expect(listed()).toEqual([862, 7, 40]);
  });
});

describe("fromOverturns: a lap under the overturns share of the budget (#2517)", () => {
  it("stops when its share is spent, keeps the issues it finished, and names where the next poll resumes", async () => {
    answering(3);

    expect(
      await fromOverturns({} as Runner, REPO, OWNER, [7, 40, 862, 900]),
    ).toEqual({
      events: [7, 40].map(overturnOf),
      resume: 40,
      warning:
        "The overturns pass spent its share of the poll's gh request budget (2 calls) after 2 of 4 decided issues. The next poll resumes after #40, so each decided issue's comments are read once a lap of a few polls.",
    });
  });

  it("starts the lap again next poll when the share ran out before any issue finished", async () => {
    answering(1);

    expect(await fromOverturns({} as Runner, REPO, OWNER, [7, 40])).toEqual({
      events: [],
      warning: expect.stringContaining(
        "after 0 of 2 decided issues. The next poll starts the lap again",
      ) as unknown,
    });
  });

  it("covers more decided issues than one share in two polls, with no gap and no duplicates", async () => {
    answering(3);
    const first = await fromOverturns({} as Runner, REPO, OWNER, [7, 40, 862]);
    if (typeof first === "string") {
      throw new Error(first);
    }
    answering(3);
    const second = await fromOverturns(
      {} as Runner,
      REPO,
      OWNER,
      [7, 40, 862],
      first.resume,
    );
    if (typeof second === "string") {
      throw new Error(second);
    }

    expect([...first.events, ...second.events.slice(0, 1)]).toEqual(
      [7, 40, 862].map(overturnOf),
    );
    // The second poll wraps round to the first issue after the last: only a full lap repeats one.
    expect(second.events).toEqual([862, 7].map(overturnOf));
  });

  it("passes any other failure on, since only a spent share is a planned stop", async () => {
    vi.mocked(pages).mockRejectedValue(new Error("boom"));

    await expect(fromOverturns({} as Runner, REPO, OWNER, [7])).rejects.toThrow(
      "boom",
    );
  });
});
