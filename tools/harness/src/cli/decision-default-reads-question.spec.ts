import { beforeEach, describe, expect, it, vi } from "vitest";
import { ghJson } from "../ledger/index.js";
import { readGraphIssues, type IssueInput } from "../plan/index.js";
import { contextWith } from "./command-support.js";
import { readDueDecisions } from "./decision-default-reads.js";

vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  ghJson: vi.fn(),
}));
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readGraphIssues: vi.fn(),
}));
vi.mock("./decision-carry.js", () => ({
  authoredIssueView: vi.fn(),
  carriedOfPort: vi.fn(),
}));

const REPO = "corekraft/kore";
const OWNER = "corekraft-owner";
const NOW = "2026-12-26T12:00:00.000Z";
const QUESTION = "May we act while hold all stands";

function briefBody(question: string): string {
  return [
    "### Question",
    "",
    question,
    "",
    "### Declared category",
    "",
    "Product scope",
    "",
    "### Options",
    "",
    "A. Take the first.",
    "B. Take the second.",
    "",
    "### Evidence links",
    "",
    "- #2246",
    "",
    "### Recommendation",
    "",
    "Option A, because the restore drill needs it.",
    "",
    "### Two-way-door tests",
    "",
    "- [x] Behind an off flag, or changes no behaviour",
    "- [x] git revert undoes it completely",
    "- [x] No external effect: nothing bought, published, emailed or issued as a credential",
    "- [x] Destroys nothing and supersedes no accepted ADR",
    "",
    "### What was tried to make it reversible",
    "",
    "- flag: a flag, behind which the store is read but not written.",
    "- split: none, the store is one unit.",
    "- staged: none, the change is one step.",
    "- alternative: none, the store stays as it is.",
    "- first step: write the store read-only first.",
    "",
    "### Unblocks",
    "",
    "#101 and #102",
    "",
    "### Recommended default and its date, or none",
    "",
    "Option B, 2026-12-10",
  ].join("\n");
}

const VIEW = {
  createdAt: "2026-12-20T08:00:00Z",
  comments: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(ghJson).mockResolvedValue(VIEW as never);
});

describe("readDueDecisions hands the default the matched name of a question that names hold all", () => {
  it("names the charter limit for a brief question with no question mark, with the charter matcher on", async () => {
    vi.mocked(readGraphIssues).mockResolvedValue([
      {
        number: 7,
        state: "open",
        labels: ["shape:decision"],
        body: briefBody(QUESTION),
      } as never as IssueInput,
    ]);

    const read = await readDueDecisions(
      contextWith({ runner: { run: vi.fn() } }, {}, false),
      REPO,
      OWNER,
      NOW,
      { trust: undefined, charterOn: true },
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
