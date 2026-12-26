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
import { authoredIssueView } from "./decision-carry.js";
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
const TRUST = { owner: OWNER };
const DECISION: IssueInput = {
  number: 7,
  state: "open",
  labels: ["shape:decision"],
  body: "B7",
  blockedBy: [],
} as never;

const context = () => contextWith({ runner: { run: vi.fn() } }, {}, false);

function authored(body: string, login: string, type: string) {
  return {
    body,
    createdAt: "2026-11-26T09:00:00Z",
    id: 1,
    url: "https://github.com/corekraft/kore/issues/7#issuecomment-1",
    login,
    author: { login, type },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readGraphIssues).mockResolvedValue([DECISION]);
  vi.mocked(parseBrief).mockReturnValue({ brief: {} } as never);
  vi.mocked(parseVerdict).mockImplementation((body: string) =>
    body === "VERDICT" ? ({ verdict: {} } as never) : undefined,
  );
  vi.mocked(parseWriterMarker).mockReturnValue({ session: "pane-7" } as never);
  vi.mocked(unreadableVerdicts).mockReturnValue([]);
  vi.mocked(matchedParts).mockReturnValue(MATCHED_PARTS);
  vi.mocked(matchedByParts).mockReturnValue("secret-path");
  vi.mocked(ghJson).mockResolvedValue({ createdAt: "2026-11-25T08:00:00Z" });
});

describe("readDueDecisions with marker-known-authors on", () => {
  it("hands the rule the comments the authored view keeps, so only those are verdicts or posted", async () => {
    vi.mocked(authoredIssueView).mockResolvedValue({
      value: {
        createdAt: "2026-11-25T08:00:00Z",
        comments: [
          authored("approve", OWNER, "User"),
          authored("VERDICT", "kore-judge[bot]", "Bot"),
        ],
      } as never,
    });

    const read = await readDueDecisions(context(), REPO, OWNER, NOW, {
      trust: TRUST,
    });

    expect(read).toMatchObject({
      value: {
        due: [
          {
            rule: {
              verdicts: ["VERDICT"],
              comments: [{ body: "approve", issue: 7 }],
            },
            posted: ["approve", "VERDICT"],
          },
        ],
      },
    });
  });

  it("reads the issue through the authored view with its createdAt field, and no gh issue view", async () => {
    vi.mocked(authoredIssueView).mockResolvedValue({
      value: { createdAt: "2026-11-25T08:00:00Z", comments: [] } as never,
    });

    await readDueDecisions(context(), REPO, OWNER, NOW, { trust: TRUST });

    expect(authoredIssueView).toHaveBeenCalledWith(
      expect.anything(),
      REPO,
      7,
      "createdAt",
      TRUST,
    );
    expect(ghJson).not.toHaveBeenCalled();
  });

  it("refuses with the authored view's error when the comments cannot be read", async () => {
    vi.mocked(authoredIssueView).mockResolvedValue({
      error: "the comments carry no author field",
    });

    await expect(
      readDueDecisions(context(), REPO, OWNER, NOW, { trust: TRUST }),
    ).resolves.toEqual({ error: "the comments carry no author field" });
  });
});

describe("readDueDecisions with marker-known-authors off", () => {
  it("reads the comments with gh issue view, as before, and never through the trusted read", async () => {
    vi.mocked(ghJson).mockResolvedValue({
      createdAt: "2026-11-25T08:00:00Z",
      comments: [
        {
          author: { login: "some-pane" },
          body: "VERDICT",
          createdAt: "2026-11-28T09:00:00Z",
        },
      ],
    });

    const read = await readDueDecisions(context(), REPO, OWNER, NOW, {
      trust: undefined,
    });

    expect(ghJson).toHaveBeenCalledWith(expect.anything(), "issue view", [
      "issue",
      "view",
      "7",
      "--repo",
      REPO,
      "--json",
      "createdAt,comments",
    ]);
    expect(authoredIssueView).not.toHaveBeenCalled();
    expect(read).toMatchObject({
      value: { due: [{ rule: { verdicts: ["VERDICT"] } }] },
    });
  });
});
