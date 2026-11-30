import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseDeclaration } from "../judge/index.js";
import { readSender } from "../sender/index.js";
import {
  ownerApproved,
  twoWayDigestFalls,
  twoWayDigestItems,
  type DigestDefault,
  type DigestPull,
} from "./two-way-digest.js";

// The unit reads a pull request's declared pattern through the judge and a comment's sender line through
// the sender. Both are mocked, so each test sets what they return and asserts only the digest's own rules.

vi.mock("../judge/index.js");
vi.mock("../sender/index.js");

const SINCE = "2026-11-22";
const OWNER = "corekraft-owner";
const MERGED_AT = "2026-11-25T10:00:00Z";

/** A merged pull request that declares no approval: the default fixture each test changes. */
function pull(overrides: Partial<DigestPull> = {}): DigestPull {
  return {
    number: 2362,
    title: "Evidence proof",
    body: "Safety pattern: no-behaviour-change\n",
    labels: ["product-harness"],
    mergedAt: MERGED_AT,
    reviews: [],
    comments: [],
    ...overrides,
  };
}

/** A defaulted decision that no later owner action overturned. */
function defaulted(overrides: Partial<DigestDefault> = {}): DigestDefault {
  return {
    number: 2264,
    title: "Decision: which store holds the backups?",
    labels: ["product-factory"],
    defaultedAt: "2026-11-24T09:00:00Z",
    overturned: false,
    ...overrides,
  };
}

const APPROVAL_BY_OWNER = {
  author: OWNER,
  state: "APPROVED",
  at: "2026-11-25T09:00:00Z",
};

beforeEach(() => {
  vi.resetAllMocks();
  // A pull request declares the one pattern its body names; a comment carries no sender line.
  vi.mocked(parseDeclaration).mockReturnValue({
    ok: true,
    pattern: "no-behaviour-change",
    idea: undefined,
    expandStep: undefined,
  });
  vi.mocked(readSender).mockReturnValue(undefined);
});

describe("ownerApproved: the owner's approval before the merge", () => {
  it("counts an APPROVED review by the owner login submitted before the merge", () => {
    expect(ownerApproved(pull({ reviews: [APPROVAL_BY_OWNER] }), OWNER)).toBe(
      true,
    );
  });

  it("matches the owner login without regard to case", () => {
    const review = { ...APPROVAL_BY_OWNER, author: "Corekraft-Owner" };
    expect(ownerApproved(pull({ reviews: [review] }), OWNER)).toBe(true);
  });

  it("does not count a review by another login, or one that is not an approval", () => {
    const reviews = [
      { ...APPROVAL_BY_OWNER, author: "kore-judge" },
      { ...APPROVAL_BY_OWNER, state: "COMMENTED" },
    ];
    expect(ownerApproved(pull({ reviews }), OWNER)).toBe(false);
  });

  it("does not count an approval given after the merge", () => {
    const late = { ...APPROVAL_BY_OWNER, at: "2026-11-26T09:00:00Z" };
    expect(ownerApproved(pull({ reviews: [late] }), OWNER)).toBe(false);
  });

  it("counts a bare approve comment by the owner login", () => {
    const comments = [
      { author: OWNER, body: "  Approve\n", at: "2026-11-25T08:00:00Z" },
    ];
    expect(ownerApproved(pull({ comments }), OWNER)).toBe(true);
  });

  it("does not count a comment that only mentions approve, or a sender-signed relay of it", () => {
    vi.mocked(readSender).mockImplementation((body) =>
      body.startsWith("sender:") ? { command: "gh pr comment" } : undefined,
    );
    const comments = [
      {
        author: OWNER,
        body: "I would approve this after the tests",
        at: "2026-11-25T08:00:00Z",
      },
      {
        author: OWNER,
        body: "sender: the main session (gh pr comment)\n\napprove",
        at: "2026-11-25T08:01:00Z",
      },
    ];
    expect(ownerApproved(pull({ comments }), OWNER)).toBe(false);
  });
});

describe("twoWayDigestItems: the window", () => {
  it("lists a default taken on the window's first day, and leaves out one taken the day before", () => {
    const items = twoWayDigestItems({
      since: SINCE,
      owner: OWNER,
      defaults: [
        defaulted({ number: 1, defaultedAt: "2026-11-22T00:00:00Z" }),
        defaulted({ number: 2, defaultedAt: "2026-11-21T23:59:59Z" }),
      ],
      pulls: [],
      reverted: new Set(),
    });
    expect(items.map((item) => item.subject)).toEqual(["#1"]);
  });

  it("leaves out a merged pull request that merged before the window", () => {
    const items = twoWayDigestItems({
      since: SINCE,
      owner: OWNER,
      defaults: [],
      pulls: [pull({ mergedAt: "2026-11-21T12:00:00Z" })],
      reverted: new Set(),
    });
    expect(items).toEqual([]);
  });
});

describe("twoWayDigestItems: defaults", () => {
  it("lists a defaulted decision as a two-way default, dated by its default, with no evidence yet", () => {
    const [item] = twoWayDigestItems({
      since: SINCE,
      owner: OWNER,
      defaults: [defaulted()],
      pulls: [],
      reverted: new Set(),
    });
    expect(item).toEqual({
      kind: "default",
      subject: "#2264",
      title: "Decision: which store holds the backups?",
      date: "2026-11-24",
      pattern: "two-way",
      product: "factory",
      evidence: undefined,
      mark: "none",
    });
  });

  it("marks a default that an owner action later overturned", () => {
    const [item] = twoWayDigestItems({
      since: SINCE,
      owner: OWNER,
      defaults: [defaulted({ overturned: true })],
      pulls: [],
      reverted: new Set(),
    });
    expect(item?.mark).toBe("overturned");
  });
});

describe("twoWayDigestItems: merges without an owner approval", () => {
  it("lists a merged pull request the owner did not approve, tagged with its declared pattern and product", () => {
    const [item] = twoWayDigestItems({
      since: SINCE,
      owner: OWNER,
      defaults: [],
      pulls: [pull()],
      reverted: new Set(),
    });
    expect(item).toEqual({
      kind: "unasked-merge",
      subject: "PR #2362",
      title: "Evidence proof",
      date: "2026-11-25",
      pattern: "no-behaviour-change",
      product: "harness",
      evidence: undefined,
      mark: "none",
    });
  });

  it("names a pull request whose body declares no safety pattern as none declared, with no product", () => {
    vi.mocked(parseDeclaration).mockReturnValue({
      ok: false,
      reason: "The PR declares no safety pattern.",
    });
    const [item] = twoWayDigestItems({
      since: SINCE,
      owner: OWNER,
      defaults: [],
      pulls: [pull({ body: "no pattern here", labels: [] })],
      reverted: new Set(),
    });
    expect(item?.pattern).toBe("none declared");
    expect(item?.product).toBeUndefined();
  });

  it("excludes a pull request the owner approved", () => {
    const items = twoWayDigestItems({
      since: SINCE,
      owner: OWNER,
      defaults: [],
      pulls: [pull({ reviews: [APPROVAL_BY_OWNER] })],
      reverted: new Set(),
    });
    expect(items).toEqual([]);
  });

  it("marks a pull request that a later revert reverted", () => {
    const [item] = twoWayDigestItems({
      since: SINCE,
      owner: OWNER,
      defaults: [],
      pulls: [pull({ number: 2300 })],
      reverted: new Set([2300]),
    });
    expect(item?.mark).toBe("reverted");
  });
});

describe("twoWayDigestFalls: the falls of the window", () => {
  it("lists each fall from the window's first day on, dated by its day, with its capability, product and rung lost", () => {
    const falls = twoWayDigestFalls({
      since: SINCE,
      falls: [
        {
          capability: "before-window",
          product: "kore",
          rung: "built",
          at: "2026-11-21T23:59:59.000Z",
        },
        {
          capability: "first-day",
          product: "ship-an-app",
          rung: "contract",
          at: "2026-11-22T00:00:00.000Z",
        },
        {
          capability: "later",
          product: "kore",
          rung: "decided",
          at: "2026-11-30T12:00:00.000Z",
        },
      ],
    });

    expect(falls).toEqual([
      {
        date: "2026-11-22",
        capability: "first-day",
        product: "ship-an-app",
        rung: "contract",
      },
      {
        date: "2026-11-30",
        capability: "later",
        product: "kore",
        rung: "decided",
      },
    ]);
  });

  it("returns no fall when none fell from the window's first day on", () => {
    const falls = twoWayDigestFalls({
      since: SINCE,
      falls: [
        {
          capability: "before-window",
          product: "kore",
          rung: "built",
          at: "2026-11-21T23:59:59.000Z",
        },
      ],
    });

    expect(falls).toEqual([]);
  });
});
