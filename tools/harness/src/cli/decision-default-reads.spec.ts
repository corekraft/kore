import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  matchedBy,
  matchedText,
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
import { carriedOfPort } from "./decision-carry.js";
import { readDueDecisions, repoOf } from "./decision-default-reads.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  matchedBy: vi.fn(),
  matchedText: vi.fn(),
  parseBrief: vi.fn(),
  parseVerdict: vi.fn(),
  parseWriterMarker: vi.fn(),
  unreadableVerdicts: vi.fn(),
}));
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  ghJson: vi.fn(),
}));
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));

vi.mock("./decision-carry.js", () => ({ carriedOfPort: vi.fn() }));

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
  vi.mocked(matchedText).mockReturnValue("the matched text");
  vi.mocked(matchedBy).mockReturnValue("secret-path");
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

    const read = await readDueDecisions(context(), REPO, OWNER, NOW);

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

    const read = await readDueDecisions(context(), REPO, OWNER, NOW);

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
    expect(matchedBy).toHaveBeenCalledWith("the matched text", false);
  });

  it("refuses with the graph's message when the open issues cannot be read", async () => {
    vi.mocked(readGraphIssues).mockRejectedValue(
      new GraphReadError(
        "gh returned an unreadable answer for the open issues; rerun the command.",
      ),
    );

    expect(await readDueDecisions(context(), REPO, OWNER, NOW)).toEqual({
      error:
        "gh returned an unreadable answer for the open issues; rerun the command.",
    });
  });

  it("refuses with gh's message when a decision's view cannot be read, so no default is taken on a partial read", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);
    vi.mocked(ghJson).mockResolvedValue("gh issue view failed for #7");

    expect(await readDueDecisions(context(), REPO, OWNER, NOW)).toEqual({
      error: "gh issue view failed for #7",
    });
  });
});

describe("readDueDecisions with the charter matcher on", () => {
  it("matches with the flag on and hands the rule charterOn: true", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);
    vi.mocked(matchedText).mockReturnValue("the matched text");

    const read = await readDueDecisions(context(), REPO, OWNER, NOW, {
      charterOn: true,
    });

    expect(matchedText).toHaveBeenCalledWith("B7", BRIEF, true);
    expect(matchedBy).toHaveBeenCalledWith("the matched text", true);
    expect(read).toMatchObject({
      value: { due: [{ rule: { charterOn: true } }] },
    });
  });
});

describe("readDueDecisions keeps a challenger verdict comment that cannot be read", () => {
  it("keeps the unreadable verdict among the rule's verdicts, and drops a comment with no verdict marker", async () => {
    const unreadable = '<!-- decision-verdict {"brief":7,"door":"maybe"} -->';
    vi.mocked(unreadableVerdicts).mockImplementation((bodies) =>
      bodies.filter((body) => body === unreadable),
    );
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);
    vi.mocked(ghJson).mockResolvedValue({
      createdAt: "2026-11-25T08:00:00Z",
      comments: [
        {
          author: { login: "some-pane" },
          body: unreadable,
          createdAt: "2026-11-28T09:00:00Z",
        },
        {
          author: { login: "some-pane" },
          body: "a note",
          createdAt: "2026-11-27T09:00:00Z",
        },
      ],
    } as never);

    const read = await readDueDecisions(context(), REPO, OWNER, NOW);

    expect(read).toMatchObject({
      value: { due: [{ rule: { verdicts: [unreadable] } }] },
    });
  });
});

describe("readDueDecisions with the unreadable verdict flag on", () => {
  it("hands the rule unreadableOn: true while the flag is on, and nothing while it is off", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);

    const on = await readDueDecisions(context(), REPO, OWNER, NOW, {
      unreadableOn: true,
    });
    const off = await readDueDecisions(context(), REPO, OWNER, NOW);

    expect(on).toMatchObject({
      value: { due: [{ rule: { unreadableOn: true } }] },
    });
    expect(off).not.toMatchObject({
      value: { due: [{ rule: { unreadableOn: true } }] },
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

    expect(await readDueDecisions(context(), REPO, OWNER, NOW)).toMatchObject({
      value: { due: [{ rule: { paused: true } }] },
    });
  });

  it("marks a decision with neither label as not paused", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);

    expect(await readDueDecisions(context(), REPO, OWNER, NOW)).toMatchObject({
      value: { due: [{ rule: { paused: false } }] },
    });
  });
});

describe("readDueDecisions with the ledger's supersession chains", () => {
  const LEDGER = { listOfKind: vi.fn() };
  const carriedOf = vi.fn();
  const read = (chains?: typeof LEDGER) =>
    readDueDecisions(context(), REPO, OWNER, NOW, { chains });

  beforeEach(() => {
    carriedOf.mockReset();
    vi.mocked(carriedOfPort).mockReturnValue(carriedOf);
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);
  });

  it("puts the round carried to a decision into its rule", async () => {
    const carried = { from: 5, verdicts: ["v"] };
    carriedOf.mockResolvedValue({ value: carried });

    await expect(read(LEDGER)).resolves.toMatchObject({
      value: { due: [{ rule: { issue: 7, carried } }] },
    });
    expect(carriedOf).toHaveBeenCalledWith(7);
  });

  it("fails the read when a chain cannot be read", async () => {
    carriedOf.mockResolvedValue({ error: "gh failed" });

    await expect(read(LEDGER)).resolves.toEqual({ error: "gh failed" });
  });

  it("reads no chain without a ledger", async () => {
    await read();

    expect(carriedOfPort).not.toHaveBeenCalled();
  });
});
