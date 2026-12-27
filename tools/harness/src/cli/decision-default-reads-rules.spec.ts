import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  matchedByParts,
  matchedParts,
  parseBrief,
  parseVerdict,
  parseWriterMarker,
  unreadableVerdicts,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import { readGraphIssues, type IssueInput } from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { carriedOfPort } from "./decision-carry.js";
import { readDueDecisions } from "./decision-default-reads.js";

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

describe("readDueDecisions with the charter matcher on", () => {
  it("matches with the flag on and hands the rule charterOn: true", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);
    vi.mocked(matchedParts).mockReturnValue(MATCHED_PARTS);

    const read = await readDueDecisions(context(), REPO, OWNER, NOW, {
      trust: undefined,
      charterOn: true,
    });

    expect(matchedParts).toHaveBeenCalledWith("B7", BRIEF, true);
    expect(matchedByParts).toHaveBeenCalledWith(MATCHED_PARTS, true);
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

    const read = await readDueDecisions(context(), REPO, OWNER, NOW, {
      trust: undefined,
    });

    expect(read).toMatchObject({
      value: { due: [{ rule: { verdicts: [unreadable] } }] },
    });
  });
});

describe("readDueDecisions with the unreadable verdict flag on", () => {
  it("hands the rule unreadableOn: true while the flag is on, and nothing while it is off", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([decision(7)]);

    const on = await readDueDecisions(context(), REPO, OWNER, NOW, {
      trust: undefined,
      unreadableOn: true,
    });
    const off = await readDueDecisions(context(), REPO, OWNER, NOW, {
      trust: undefined,
    });

    expect(on).toMatchObject({
      value: { due: [{ rule: { unreadableOn: true } }] },
    });
    expect(off).not.toMatchObject({
      value: { due: [{ rule: { unreadableOn: true } }] },
    });
  });
});

describe("readDueDecisions with the ledger's supersession chains", () => {
  const LEDGER = { listOfKind: vi.fn() };
  const carriedOf = vi.fn();
  const read = (chains?: typeof LEDGER) =>
    readDueDecisions(context(), REPO, OWNER, NOW, { chains, trust: undefined });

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
