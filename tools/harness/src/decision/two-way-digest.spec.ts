import { beforeEach, describe, expect, it, vi } from "vitest";
import { evidenceLinkOf, evidenceStatusOf } from "../evidence/index.js";
import { parseDeclaration } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { readSender } from "../sender/index.js";
import type { DigestItem } from "./two-way-digest-render.js";
import {
  ownerApproved,
  twoWayDigestFalls,
  twoWayDigestItems,
} from "./two-way-digest.js";
import {
  APPROVAL_BY_OWNER,
  HEAD,
  OWNER,
  REPO,
  SINCE,
  defaulted,
  pull,
} from "./two-way-digest-support.js";

// The unit reads a pull request's declared pattern through the judge, a comment's sender line through
// the sender, and a merged head's kore/evidence link through the evidence domain. All three are mocked,
// and so is the runner, so each test sets what they return and asserts only the digest's own rules.
// The evidence link's own reads are in two-way-digest-evidence.spec.ts.

vi.mock("../evidence/index.js");
vi.mock("../judge/index.js");
vi.mock("../sender/index.js");

/** The runner the gatherer reads the kore/evidence status through; a success status is the default. */
const statusRead = vi.fn<Runner["run"]>();
const runner: Runner = { run: statusRead };

/** The gatherer for one window: the items, or the message of the read that refused. */
function gather(
  input: Pick<
    Parameters<typeof twoWayDigestItems>[0],
    "defaults" | "pulls" | "reverted"
  >,
) {
  return twoWayDigestItems({
    since: SINCE,
    owner: OWNER,
    runner,
    repo: REPO,
    ...input,
  });
}

/** The items of a window the gatherer reads; a refusal throws its message, so no test reads one as items. */
async function itemsOf(
  input: Parameters<typeof gather>[0],
): Promise<DigestItem[]> {
  const got = await gather(input);
  if (typeof got === "string") {
    throw new Error(got);
  }
  return got;
}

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
  statusRead.mockResolvedValue({ code: 0, stdout: "{}", stderr: "" });
  vi.mocked(evidenceStatusOf).mockReturnValue({ sha: HEAD, state: "success" });
  vi.mocked(evidenceLinkOf).mockReturnValue({
    link: "https://github.com/corekraft/kore/pull/2362#evidence",
    reason: undefined,
  });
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
  it("lists a default taken on the window's first day, and leaves out one taken the day before", async () => {
    const items = await itemsOf({
      defaults: [
        defaulted({ number: 1, defaultedAt: "2026-11-22T00:00:00Z" }),
        defaulted({ number: 2, defaultedAt: "2026-11-21T23:59:59Z" }),
      ],
      pulls: [],
      reverted: new Set(),
    });
    expect(items.map((item) => item.subject)).toEqual(["#1"]);
  });

  it("leaves out a merged pull request that merged before the window, and reads no status for it", async () => {
    const items = await itemsOf({
      defaults: [],
      pulls: [pull({ mergedAt: "2026-11-21T12:00:00Z" })],
      reverted: new Set(),
    });
    expect(items).toEqual([]);
    expect(statusRead).not.toHaveBeenCalled();
  });
});

describe("twoWayDigestItems: defaults", () => {
  it("lists a defaulted decision as a two-way default, dated by its default, with no evidence yet", async () => {
    const items = await itemsOf({
      defaults: [defaulted()],
      pulls: [],
      reverted: new Set(),
    });
    expect(items).toEqual([
      {
        kind: "default",
        subject: "#2264",
        title: "Decision: which store holds the backups?",
        date: "2026-11-24",
        pattern: "two-way",
        product: "factory",
        evidence: undefined,
        mark: "none",
      },
    ]);
  });

  it("marks a default that an owner action later overturned", async () => {
    const items = await itemsOf({
      defaults: [defaulted({ overturned: true })],
      pulls: [],
      reverted: new Set(),
    });
    expect(items[0]?.mark).toBe("overturned");
  });
});

describe("twoWayDigestItems: merges without an owner approval", () => {
  it("lists a merged pull request the owner did not approve, tagged with its declared pattern, product and evidence link", async () => {
    const items = await itemsOf({
      defaults: [],
      pulls: [pull()],
      reverted: new Set(),
    });
    expect(items).toEqual([
      {
        kind: "unasked-merge",
        subject: "PR #2362",
        title: "Evidence proof",
        date: "2026-11-25",
        pattern: "no-behaviour-change",
        product: "harness",
        evidence: "https://github.com/corekraft/kore/pull/2362#evidence",
        evidenceReason: undefined,
        mark: "none",
      },
    ]);
  });

  it("names a pull request whose body declares no safety pattern as none declared, with no product", async () => {
    vi.mocked(parseDeclaration).mockReturnValue({
      ok: false,
      reason: "The PR declares no safety pattern.",
    });
    const items = await itemsOf({
      defaults: [],
      pulls: [pull({ body: "no pattern here", labels: [] })],
      reverted: new Set(),
    });
    expect(items[0]?.pattern).toBe("none declared");
    expect(items[0]?.product).toBeUndefined();
  });

  it("excludes a pull request the owner approved, and reads no status for it", async () => {
    const items = await itemsOf({
      defaults: [],
      pulls: [pull({ reviews: [APPROVAL_BY_OWNER] })],
      reverted: new Set(),
    });
    expect(items).toEqual([]);
    expect(statusRead).not.toHaveBeenCalled();
  });

  it("marks a pull request that a later revert reverted", async () => {
    const items = await itemsOf({
      defaults: [],
      pulls: [pull({ number: 2300 })],
      reverted: new Set([2300]),
    });
    expect(items[0]?.mark).toBe("reverted");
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
