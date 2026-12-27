import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  matchedByParts,
  matchedParts,
  parseBrief,
  parseVerdict,
  parseWriterMarker,
  RESERVED_CATEGORIES,
  unreadableVerdicts,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { readDueDecisions, repoOf } from "./decision-default-reads.js";

const MATCHED_PARTS = { question: "", other: ["the matched text"] };

vi.mock("../decision/index.js", () => ({
  ONE_WAY_WAIT_LABEL: "decision:one-way-wait",
  decisionNoDefaultAdvisorOn: vi.fn(),
  decisionDoubtToAdvisorOn: vi.fn(),
  decisionKeepMoneyOnlyOn: vi.fn(),
  decisionDefaultMoneyScreenOn: vi.fn(),
  BRIEF_LABEL: "shape:decision",
  PAUSED_DECISION_LABEL: "decision:paused",
  RESERVED_CATEGORIES: [
    { category: "destruction" },
    { category: "credentials" },
  ],
  matchedByParts: vi.fn(),
  matchedParts: vi.fn(),
  parseBrief: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
  unreadableVerdicts: vi.fn(),
}));
vi.mock("../flag/index.js", () => ({ FlagError: class extends Error {} }));
vi.mock("../ledger/index.js", () => ({ ghJson: vi.fn() }));
vi.mock("../plan/index.js", () => ({
  GraphReadError: class extends Error {},
  readGraphIssues: vi.fn(),
}));
vi.mock("../queue/index.js", () => ({ PAUSED_LABEL: "paused" }));

vi.mock("./decision-carry.js", () => ({
  authoredIssueView: vi.fn(),
  carriedOfPort: vi.fn(),
}));
vi.mock("./owner-stop-gate.js", () => ({ ownerStopOf: vi.fn() }));

const REPO = "corekraft/kore";
const OWNER = "corekraft-owner";
const NOW = "2026-11-30T12:00:00.000Z";
const RUNNER = { run: vi.fn() };
const BRIEF = { question: "Ship the default?", recommendation: "approve" };
const RESERVED = RESERVED_CATEGORIES.map((entry) => entry.category);

const context = () => contextWith({ runner: RUNNER }, {}, false);

const decision = (number: number, overrides: Record<string, unknown> = {}) =>
  ({
    number,
    state: "open",
    labels: ["shape:decision"],
    body: `B${number}`,
    ...overrides,
  }) as never as IssueInput;

const VIEWS: Record<string, unknown> = {
  "7": {
    createdAt: "2026-11-25T08:00:00Z",
    comments: [
      {
        author: { login: OWNER },
        body: "approve",
        createdAt: "2026-11-26T09:00:00Z",
      },
      {
        author: { login: "some-pane" },
        body: "a note",
        createdAt: "2026-11-27T09:00:00Z",
      },
      {
        author: { login: "some-pane" },
        body: "VERDICT",
        createdAt: "2026-11-28T09:00:00Z",
      },
    ],
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(parseBrief).mockImplementation((body: string) =>
    body === "B8"
      ? { missing: [{ field: "question", reason: "no question" }] }
      : ({ brief: BRIEF } as never),
  );
  vi.mocked(parseVerdict).mockImplementation((body: string) =>
    body === "VERDICT" ? ({ verdict: {} } as never) : undefined,
  );
  vi.mocked(parseWriterMarker).mockReturnValue({ session: "pane-7" } as never);
  vi.mocked(unreadableVerdicts).mockReturnValue([]);
  vi.mocked(matchedParts).mockReturnValue(MATCHED_PARTS);
  vi.mocked(matchedByParts).mockReturnValue("secret-path");
  vi.mocked(ghJson).mockImplementation(
    async (_runner, _label, args) => VIEWS[args[2] ?? ""] as never,
  );
});

describe("repoOf reads the repository's name from gh", () => {
  it("returns the name gh repo view prints", async () => {
    vi.mocked(ghJson).mockResolvedValue({ nameWithOwner: REPO });

    expect(await repoOf(context())).toEqual({ value: REPO });
  });

  it("refuses with gh's message when the read fails", async () => {
    vi.mocked(ghJson).mockResolvedValue("gh repo view failed: no auth");

    expect(await repoOf(context())).toEqual({
      error: "gh repo view failed: no auth",
    });
  });

  it("refuses, naming the fix, when gh prints no name for this checkout", async () => {
    vi.mocked(ghJson).mockResolvedValue({});

    expect(await repoOf(context())).toEqual({
      error:
        "gh repo view printed no nameWithOwner for this checkout, so decision default cannot name its repository. Check gh auth status and the checkout's remote, then rerun.",
    });
  });
});

describe("readDueDecisions hands the default each readable open decision and lists the rest", () => {
  it("reads only the open shape:decision issues, and lists a brief that cannot be read as skipped", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([
      decision(7),
      decision(8),
      decision(9, { state: "closed" }),
      decision(10, { labels: ["ready-for-agent"] }),
    ]);

    const read = await readDueDecisions(context(), REPO, OWNER, NOW, {
      trust: undefined,
    });

    expect(read).toEqual({
      value: {
        due: [expect.objectContaining({ rule: expect.anything() })],
        skipped: [
          {
            issue: 8,
            reason: "its brief is not readable: question (no question)",
          },
        ],
      },
    });
    if (!("value" in read)) {
      throw new Error("expected the reads to succeed");
    }
    expect(read.value.due.map((due) => due.rule.issue)).toEqual([7]);
    expect(ghJson).toHaveBeenCalledTimes(1);
  });
});

describe("readDueDecisions builds each rule input and refuses a partial read", () => {
  it("builds each rule input from the decision: the owner's comments, the verdicts on record, the writer, the pause and the matcher", async () => {
    const graph = [
      decision(7, { labels: ["shape:decision", "decision:paused"] }),
    ];
    vi.mocked(readGraphIssues).mockResolvedValue(graph);

    const read = await readDueDecisions(context(), REPO, OWNER, NOW, {
      trust: undefined,
    });

    expect(read).toEqual({
      value: {
        due: [
          {
            rule: {
              issue: 7,
              now: NOW,
              postedAt: "2026-11-25T08:00:00Z",
              body: "B7",
              brief: { brief: BRIEF },
              paused: true,
              comments: [
                {
                  body: "approve",
                  at: "2026-11-26T09:00:00Z",
                  issue: 7,
                },
              ],
              matched: "secret-path",
              reserved: RESERVED,
              verdicts: ["VERDICT"],
              author: "pane-7",
            },
            posted: ["approve", "a note", "VERDICT"],
            graph,
          },
        ],
        skipped: [],
      },
    });
    expect(matchedByParts).toHaveBeenCalledWith(MATCHED_PARTS, false);
  });

  it("refuses with the graph's message when the open issues cannot be read", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(
      new GraphReadError(
        "gh returned an unreadable answer for the open issues; rerun the command.",
      ),
    );

    expect(
      await readDueDecisions(context(), REPO, OWNER, NOW, { trust: undefined }),
    ).toEqual({
      error:
        "gh returned an unreadable answer for the open issues; rerun the command.",
    });
  });

  it("refuses with gh's message when a decision's view cannot be read, so no default is taken on a partial read", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);
    vi.mocked(ghJson).mockResolvedValue("gh issue view failed for #7");

    expect(
      await readDueDecisions(context(), REPO, OWNER, NOW, { trust: undefined }),
    ).toEqual({
      error: "gh issue view failed for #7",
    });
  });
});

describe("readDueDecisions holds a decision under either pause label", () => {
  it.each([
    ["the plain paused label", "paused"],
    ["the decision:paused label", "decision:paused"],
  ])("marks a decision carrying %s as paused", async (_label, label) => {
    vi.mocked(readGraphIssues).mockResolvedValue([
      decision(7, { labels: ["shape:decision", label] }),
    ]);

    expect(
      await readDueDecisions(context(), REPO, OWNER, NOW, { trust: undefined }),
    ).toMatchObject({
      value: { due: [{ rule: { paused: true } }] },
    });
  });

  it("marks a decision with neither label as not paused", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);

    expect(
      await readDueDecisions(context(), REPO, OWNER, NOW, { trust: undefined }),
    ).toMatchObject({
      value: { due: [{ rule: { paused: false } }] },
    });
  });
});
