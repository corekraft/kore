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
import { readDueDecisions } from "./decision-default-reads.js";

vi.mock("../decision/index.js", () => ({
  BRIEF_LABEL: "shape:decision",
  ONE_WAY_WAIT_LABEL: "decision:one-way-wait",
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
const NOW = "2026-12-26T12:00:00.000Z";
const QUESTION = "May we act while hold all stands";

const VIEW = {
  createdAt: "2026-12-20T08:00:00Z",
  comments: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ghJson).mockResolvedValue(VIEW as never);
  vi.mocked(parseBrief).mockReturnValue({
    brief: { question: QUESTION, recommendation: "approve" },
  } as never);
  vi.mocked(matchedParts).mockImplementation((_body, brief) => ({
    question: brief.question,
    other: [brief.recommendation],
  }));
  vi.mocked(parseVerdict).mockReturnValue(undefined);
  vi.mocked(parseWriterMarker).mockReturnValue({ session: "pane-7" } as never);
  vi.mocked(unreadableVerdicts).mockReturnValue([]);
});

describe("readDueDecisions hands the default the matched name of a question that names hold all", () => {
  it("names the charter limit for a brief question with no question mark, with the charter matcher on", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([
      {
        number: 7,
        state: "open",
        labels: ["shape:decision"],
        body: "B7",
      } as never as IssueInput,
    ]);
    vi.mocked(matchedByParts).mockImplementation(({ question }) =>
      question === QUESTION ? "charter" : undefined,
    );

    const read = await readDueDecisions(
      contextWith({ runner: { run: vi.fn() } }, {}, false),
      REPO,
      OWNER,
      NOW,
      { trust: undefined, charterOn: true },
    );

    expect(matchedByParts).toHaveBeenCalledWith(
      expect.objectContaining({ question: QUESTION }),
      true,
    );
    expect(read).toEqual({
      value: expect.objectContaining({
        due: [
          expect.objectContaining({
            rule: expect.objectContaining({ matched: "charter" }),
          }),
        ],
      }),
    });
  });
});
