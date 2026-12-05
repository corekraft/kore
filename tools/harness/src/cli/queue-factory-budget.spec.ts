import { beforeEach, describe, expect, it, vi } from "vitest";
import { factoryShare } from "../goal/index.js";
import { linkedIssuesOf } from "../products/index.js";
import {
  criticalOrderOn,
  factoryBudgetOn,
  type ReadyItem,
} from "../queue/index.js";
import { contextWith } from "./command-support.js";
import {
  applyFactoryBudget,
  criticalFirst,
  recordFactoryBudgetFor,
} from "./queue-factory-apply.js";
import {
  criticalFirstFor,
  factoryBudgetFor,
  factoryBudgetLine,
} from "./queue-factory-budget.js";
import { guardrailModeOf } from "./queue-flow-limits.js";
import { listRows, repoName } from "./queue-gh.js";

vi.mock("../queue/index.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  criticalOrderOn: vi.fn(),
  factoryBudgetOn: vi.fn(),
}));
vi.mock("../goal/index.js", () => ({ factoryShare: vi.fn() }));
vi.mock("../products/index.js", () => ({ linkedIssuesOf: vi.fn() }));
vi.mock("./queue-factory-apply.js", () => ({
  applyFactoryBudget: vi.fn(),
  criticalFirst: vi.fn(),
  recordFactoryBudgetFor: vi.fn(),
}));
vi.mock("./queue-gh.js", () => ({ listRows: vi.fn(), repoName: vi.fn() }));
vi.mock("./queue-flow-limits.js", () => ({ guardrailModeOf: vi.fn() }));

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

const budget = (record = false) =>
  factoryBudgetFor(context, "/repo", {
    issues: ISSUES,
    ready: [item(1), item(3)],
    record,
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(factoryBudgetOn).mockResolvedValue(true);
  vi.mocked(criticalOrderOn).mockResolvedValue(true);
  vi.mocked(guardrailModeOf).mockResolvedValue("enforce");
});

describe("factoryBudgetFor", () => {
  it("is nothing with the flag off, and reads no pull request or guardrail", async () => {
    vi.mocked(factoryBudgetOn).mockResolvedValue(false);

    expect(await budget()).toBeUndefined();
    expect(listRows).not.toHaveBeenCalled();
    expect(repoName).not.toHaveBeenCalled();
    expect(guardrailModeOf).not.toHaveBeenCalled();
  });

  it("shares out the open issues an open pull request names, then applies the budget to the ready tickets", async () => {
    const share = { inFlight: 2, factory: 1, share: 0.5, limit: 0.3 };
    const applied = { kept: [item(3)], refused: [1] };
    vi.mocked(listRows).mockResolvedValue([
      { number: 10, body: "two" },
      { number: 11, body: "three" },
      { number: 13 },
    ]);
    const linked: Record<string, number[]> = { two: [2], three: [3, 999] };
    vi.mocked(linkedIssuesOf).mockImplementation((body) => linked[body] ?? []);
    vi.mocked(factoryShare).mockReturnValue(share);
    vi.mocked(applyFactoryBudget).mockReturnValue(applied);

    expect(await budget()).toEqual({ mode: "enforce", ...share, ...applied });
    expect(factoryShare).toHaveBeenCalledWith([ISSUES[1], ISSUES[2]]);
    expect(applyFactoryBudget).toHaveBeenCalledWith(
      [item(1), item(3)],
      new Map(ISSUES.map(({ number, labels }) => [number, labels])),
      share,
    );
  });

  it.each(["audit", "enforce"] as const)(
    "keeps every ready ticket in audit and drops the refused ones only in enforce (%s)",
    async (mode) => {
      vi.mocked(guardrailModeOf).mockResolvedValue(mode);
      vi.mocked(listRows).mockResolvedValue([]);
      vi.mocked(factoryShare).mockReturnValue({
        inFlight: 2,
        factory: 1,
        share: 0.5,
        limit: 0.3,
      });
      vi.mocked(applyFactoryBudget).mockReturnValue({
        kept: [item(3)],
        refused: [1],
      });

      expect(await budget()).toMatchObject({
        mode,
        kept: mode === "audit" ? [item(1), item(3)] : [item(3)],
        refused: [1],
      });
      expect(guardrailModeOf).toHaveBeenCalledWith(context, "factory-budget");
    },
  );

  it("refuses when the open pull request read is full, so the share could be wrong", async () => {
    vi.mocked(listRows).mockResolvedValue(
      Array.from({ length: 200 }, (_, number) => ({ number })),
    );

    await expect(budget()).rejects.toThrow(
      "gh listed 200 open pull requests, the most this read takes",
    );
    expect(factoryShare).not.toHaveBeenCalled();
  });
});

describe("factoryBudgetFor records the budget it read only with --record", () => {
  const auditRead = () => {
    vi.mocked(factoryBudgetOn).mockResolvedValue(true);
    vi.mocked(guardrailModeOf).mockResolvedValue("audit");
    vi.mocked(listRows).mockResolvedValue([]);
    vi.mocked(factoryShare).mockReturnValue({
      inFlight: 0,
      factory: 0,
      share: null,
      limit: 0.3,
    });
    vi.mocked(applyFactoryBudget).mockReturnValue({
      kept: [item(1), item(3)],
      refused: [],
    });
  };

  it("hands the budget and the ready tickets to the recorder when run with --record, so the audit window counts them", async () => {
    auditRead();

    await budget(true);

    expect(recordFactoryBudgetFor).toHaveBeenCalledWith(
      context,
      expect.objectContaining({ mode: "audit", refused: [] }),
      [item(1), item(3)],
    );
  });

  it("reads the budget without recording it on a plain run", async () => {
    auditRead();

    expect(await budget()).toMatchObject({ mode: "audit", refused: [] });
    expect(recordFactoryBudgetFor).not.toHaveBeenCalled();
  });
});

describe("criticalFirstFor", () => {
  const ready = [item(1), item(3)];
  const labels = new Map([[1, ["product-factory"]]]);
  const critical = new Set([3]);

  it("keeps the ready tickets in their order and orders nothing with the flag off", async () => {
    vi.mocked(factoryBudgetOn).mockResolvedValue(false);

    expect(
      await criticalFirstFor(context, "/repo", ready, labels, critical),
    ).toEqual(ready);
    expect(criticalFirst).not.toHaveBeenCalled();
  });

  it("keeps main's order with lane-factory-budget on while lane-critical-path-order is off", async () => {
    vi.mocked(factoryBudgetOn).mockResolvedValue(true);
    vi.mocked(criticalOrderOn).mockResolvedValue(false);

    expect(
      await criticalFirstFor(context, "/repo", ready, labels, critical),
    ).toEqual(ready);
    expect(criticalFirst).not.toHaveBeenCalled();
  });

  it("keeps main's order with lane-critical-path-order on while lane-factory-budget is off", async () => {
    vi.mocked(factoryBudgetOn).mockResolvedValue(false);
    vi.mocked(criticalOrderOn).mockResolvedValue(true);

    expect(
      await criticalFirstFor(context, "/repo", ready, labels, critical),
    ).toEqual(ready);
    expect(criticalFirst).not.toHaveBeenCalled();
  });

  it("orders the ready tickets by criticalFirst with both flags on", async () => {
    vi.mocked(criticalFirst).mockReturnValue([item(3), item(1)]);

    expect(
      await criticalFirstFor(context, "/repo", ready, labels, critical),
    ).toEqual([item(3), item(1)]);
    expect(criticalFirst).toHaveBeenCalledWith(ready, labels, critical);
  });
});

describe("factoryBudgetLine", () => {
  const share = { inFlight: 5, factory: 2, share: 0.4, limit: 0.3 };

  const line = (mode: "audit" | "enforce", refused: number[]) =>
    factoryBudgetLine({ ...share, mode, kept: [], refused });

  it("names the share, the limit and each refused ticket in enforce", () => {
    expect(line("enforce", [4, 7])).toBe(
      "Factory budget: factory share 40% (2 of 5 in flight), limit 30%. Refused as factory tickets at the limit: #4, #7.",
    );
  });

  it("names what it would refuse in audit, and says they are still listed", () => {
    expect(line("audit", [4, 7])).toBe(
      "Factory budget: factory share 40% (2 of 5 in flight), limit 30%. Would refuse as factory tickets at the limit (audit, still listed): #4, #7.",
    );
  });

  it("names the share and the limit when nothing is refused", () => {
    expect(line("enforce", [])).toBe(
      "Factory budget: factory share 40% (2 of 5 in flight), limit 30%. Refused: none.",
    );
  });

  it("says there is no work in flight when there is none", () => {
    expect(
      factoryBudgetLine({
        mode: "enforce",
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
