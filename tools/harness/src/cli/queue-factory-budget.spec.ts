import { beforeEach, describe, expect, it, vi } from "vitest";
import { factoryBudgetOn, type ReadyItem } from "../queue/index.js";
import { contextWith } from "./command-support.js";
import { factoryBudgetFor, factoryBudgetLine } from "./queue-factory-budget.js";
import { listRows, repoName } from "./queue-gh.js";

vi.mock("../queue/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  factoryBudgetOn: vi.fn(),
}));
vi.mock("./queue-gh.js", () => ({ listRows: vi.fn(), repoName: vi.fn() }));

const issue = (number: number, labels: string[]) => ({
  number,
  state: "open" as const,
  labels,
  body: "",
  blockedBy: [],
});

const ISSUES = [
  issue(1, ["product-factory"]),
  issue(2, ["product-factory"]),
  issue(3, ["product-ship-an-app"]),
];

const item = (number: number): ReadyItem => ({
  number,
  priority: 2,
  unblocks: 0,
  class: "standard",
  score: 0,
});

const context = contextWith({}, {}, false, "lane");

const budget = () =>
  factoryBudgetFor(context, "/repo", {
    issues: ISSUES,
    ready: [item(1), item(3)],
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(factoryBudgetOn).mockResolvedValue(true);
});

describe("factoryBudgetFor", () => {
  it("is nothing with the flag off, and reads no pull request", async () => {
    vi.mocked(factoryBudgetOn).mockResolvedValue(false);

    expect(await budget()).toBeUndefined();
    expect(listRows).not.toHaveBeenCalled();
    expect(repoName).not.toHaveBeenCalled();
  });

  it("counts as in flight the open issues an open pull request names, and refuses factory tickets at the limit", async () => {
    vi.mocked(listRows).mockResolvedValue([
      { number: 10, body: "Refs #2" },
      { number: 11, body: "Refs #3" },
      { number: 12, body: "Refs #999" },
      { number: 13 },
    ]);

    expect(await budget()).toEqual({
      inFlight: 2,
      factory: 1,
      share: 0.5,
      limit: 0.3,
      kept: [item(3)],
      refused: [1],
    });
  });
});

describe("factoryBudgetLine", () => {
  const share = { inFlight: 5, factory: 2, share: 0.4, limit: 0.3 };

  it("names the share, the limit and each refused ticket", () => {
    expect(factoryBudgetLine({ ...share, kept: [], refused: [4, 7] })).toBe(
      "Factory budget: factory share 40% (2 of 5 in flight), limit 30%. Refused as factory tickets at the limit: #4, #7.",
    );
  });

  it("names the share and the limit when nothing is refused", () => {
    expect(factoryBudgetLine({ ...share, kept: [], refused: [] })).toBe(
      "Factory budget: factory share 40% (2 of 5 in flight), limit 30%. Refused: none.",
    );
  });

  it("says there is no work in flight when there is none", () => {
    expect(
      factoryBudgetLine({
        inFlight: 0,
        factory: 0,
        share: null,
        limit: 0.3,
        kept: [],
        refused: [],
      }),
    ).toBe(
      "Factory budget: factory share none (0 of 0 in flight), limit 30%. Refused: none.",
    );
  });
});
