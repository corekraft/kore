import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeIssueBlocks } from "../decision/index.js";
import {
  loopScorecardOn,
  renderScorecard,
  scorecardOf,
  shorterScorecard,
  type Scorecard,
} from "../goal/index.js";
import { ghJson } from "../ledger/index.js";
import { contextWith } from "./command-support.js";
import { scorecard } from "./flow-scorecard-command.js";
import {
  readOwnerItemsWithoutPage,
  renderOwnerItems,
} from "./flow-scorecard-owner-items.js";
import { readScorecardSource } from "./flow-scorecard-reads.js";

vi.mock("./flow-scorecard-owner-items.js", () => ({
  readOwnerItemsWithoutPage: vi.fn(),
  renderOwnerItems: vi.fn(),
}));
vi.mock("../decision/index.js", () => ({ writeIssueBlocks: vi.fn() }));
vi.mock("../goal/index.js", () => ({
  loopScorecardOn: vi.fn(),
  renderScorecard: vi.fn(),
  scorecardOf: vi.fn(),
  shorterScorecard: vi.fn(() => "short block"),
  ScorecardError: class extends Error {},
  SCORECARD_BLOCK: "loop-scorecard",
}));
vi.mock("../ledger/index.js", () => ({
  ghJson: vi.fn(),
  OWNER_ITEMS_ISSUE: 1923,
}));
vi.mock("./flow-scorecard-reads.js", () => ({ readScorecardSource: vi.fn() }));

const CARD = {
  asOf: "2026-12-15T12:00:00.000Z",
  productOutcomes: 3,
  ownerInterrupts: 2,
  factoryShare: { inFlight: 5, factory: 2, share: 0.4, limit: 0.3 },
} as unknown as Scorecard;
const BODY = "<!-- loop-scorecard:start -->\n<!-- loop-scorecard:end -->";

let out: string;
let err: string;

function run(options: Record<string, boolean> = {}, json = false) {
  const context = contextWith(
    {
      runner: {},
      fs: {},
      root: async () => "/repo",
      clock: { now: () => new Date(CARD.asOf) },
      stdout: (text: string) => (out += text),
      stderr: (text: string) => (err += text),
    },
    options,
    json,
  );
  return scorecard.run(context);
}

beforeEach(() => {
  out = "";
  err = "";
  vi.clearAllMocks();
  vi.mocked(shorterScorecard).mockReturnValue("short block");
  vi.mocked(loopScorecardOn).mockResolvedValue(true);
  vi.mocked(scorecardOf).mockReturnValue(CARD);
  vi.mocked(renderScorecard).mockReturnValue("the block");
  vi.mocked(readScorecardSource).mockResolvedValue(
    {} as Awaited<ReturnType<typeof readScorecardSource>>,
  );
  vi.mocked(ghJson).mockImplementation(async (_, what) =>
    what === "repo view" ? { nameWithOwner: "o/r" } : { body: BODY },
  );
  vi.mocked(writeIssueBlocks).mockResolvedValue({ ok: true, body: "" });
  vi.mocked(readOwnerItemsWithoutPage).mockResolvedValue(OWNER);
  vi.mocked(renderOwnerItems).mockImplementation((_, shorter) =>
    shorter ? "short owner" : "owner list",
  );
});

const OWNER = {
  count: 1,
  items: [{ number: 101, title: "Pick a bucket", url: "https://x/101" }],
};

describe("flow scorecard", () => {
  it("writes the block into the owner-items issue", async () => {
    expect(await run()).toBe(0);
    expect(writeIssueBlocks).toHaveBeenCalledWith(
      {},
      { repo: "o/r", issue: 1923, cwd: "/repo" },
      [
        {
          name: "loop-scorecard",
          content: "the block\nowner list",
          shorter: ["short block\nshort owner"],
        },
      ],
    );
    expect(scorecardOf).toHaveBeenCalledWith({}, BODY, new Date(CARD.asOf));
    expect(out).toContain("the block");
  });

  it("prints the three metrics as json", async () => {
    expect(await run({}, true)).toBe(0);
    expect(JSON.parse(out)).toMatchObject({
      productOutcomes: 3,
      ownerInterrupts: 2,
      factoryShare: { share: 0.4 },
      written: true,
    });
  });

  it("writes nothing on a dry run, with the flag off too", async () => {
    vi.mocked(loopScorecardOn).mockResolvedValue(false);
    expect(await run({ "dry-run": true }, true)).toBe(0);
    expect(writeIssueBlocks).not.toHaveBeenCalled();
    expect(JSON.parse(out)).toMatchObject({ dryRun: true, written: false });
  });

  it("refuses to write while the loop-scorecard flag is off, and reads nothing", async () => {
    vi.mocked(loopScorecardOn).mockResolvedValue(false);
    expect(await run()).toBe(1);
    expect(err).toContain("loop-scorecard");
    expect(err).toContain("--dry-run");
    expect(writeIssueBlocks).not.toHaveBeenCalled();
    expect(ghJson).not.toHaveBeenCalled();
    expect(readOwnerItemsWithoutPage).not.toHaveBeenCalled();
  });
});

describe("flow scorecard refusals", () => {
  it.each([
    [
      "the issue lacks the block's markers",
      () =>
        vi
          .mocked(writeIssueBlocks)
          .mockResolvedValue({ ok: false, error: "no marker" }),
      "no marker",
    ],
    [
      "a read fails",
      () =>
        vi
          .mocked(readScorecardSource)
          .mockResolvedValue({ error: "gh failed" }),
      "gh failed",
    ],
    [
      "the repository has no name",
      () => vi.mocked(ghJson).mockResolvedValue({}),
      "nameWithOwner",
    ],
  ])("fails with the cause when %s", async (_, arrange, cause) => {
    arrange();
    expect(await run()).toBe(1);
    expect(err).toContain(cause);
  });
});

describe("flow scorecard owner list", () => {
  it("lists the open owner items without a page in the block, from the read", async () => {
    expect(await run()).toBe(0);
    expect(readOwnerItemsWithoutPage).toHaveBeenCalledWith({}, "o/r");
    expect(renderOwnerItems).toHaveBeenCalledWith(OWNER, false);
    expect(out).toContain("owner list");
  });

  it("prints the owner items without a page as json, under a named key", async () => {
    expect(await run({}, true)).toBe(0);
    expect(JSON.parse(out)).toMatchObject({ ownerItemsWithoutPage: OWNER });
  });

  it("fails with the cause and writes nothing when the owner-items read fails", async () => {
    vi.mocked(readOwnerItemsWithoutPage).mockResolvedValue({
      error: "gh decision pages failed: boom",
    });
    expect(await run()).toBe(1);
    expect(err).toContain("gh decision pages failed: boom");
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });

  it("prints the owner list on a dry run and writes nothing", async () => {
    expect(await run({ "dry-run": true })).toBe(0);
    expect(out).toContain("owner list");
    expect(writeIssueBlocks).not.toHaveBeenCalled();
  });
});
