import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordFactoryVerdicts } from "../queue/index.js";
import type { CommandContext } from "../runtime/index.js";
import { fakeLedger } from "./command-support.js";
import { openLedger } from "./ledger-commands.js";
import {
  recordFactoryBudget,
  recordFactoryBudgetFor,
} from "./queue-factory-apply.js";
import type { FactoryBudget } from "./queue-factory-budget.js";
import { QueueError } from "./queue-error.js";

vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("../queue/index.js", () => ({
  applyFactoryBudget: vi.fn(),
  isBudgeted: vi.fn(),
  isFactory: vi.fn(),
  recordFactoryVerdicts: vi.fn(),
}));

const AT = "2026-01-02T03:04:05.000Z";
const READY = [{ number: 11 }, { number: 12 }];
const RERUN = "rerun `harness queue lanes-ready <lane> --record`";

function budget(overrides: Partial<FactoryBudget> = {}): FactoryBudget {
  return {
    mode: "audit",
    inFlight: 5,
    factory: 3,
    share: 0.6,
    limit: 0.5,
    kept: [],
    refused: [],
    ...overrides,
  };
}

const context = {
  deps: { clock: { now: () => new Date(AT) } },
} as unknown as CommandContext;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(recordFactoryVerdicts).mockResolvedValue(undefined);
});

describe("recordFactoryBudget hands the queue's verdicts to the audit window", () => {
  it("passes each refused ticket as refused and each other ready ticket as kept, from the queue", async () => {
    const { ledger } = fakeLedger();

    await recordFactoryBudget(ledger, AT, budget({ refused: [11] }), READY);

    expect(recordFactoryVerdicts).toHaveBeenCalledExactlyOnceWith(
      ledger,
      AT,
      [
        { ticket: 11, outcome: "refused" },
        { ticket: 12, outcome: "kept" },
      ],
      "queue",
    );
  });

  it("passes a refused ticket that is not in the ready list as refused, with no kept verdict", async () => {
    const { ledger } = fakeLedger();

    await recordFactoryBudget(ledger, AT, budget({ refused: [11] }), []);

    expect(recordFactoryVerdicts).toHaveBeenCalledExactlyOnceWith(
      ledger,
      AT,
      [{ ticket: 11, outcome: "refused" }],
      "queue",
    );
  });
});

describe("recordFactoryBudget records nothing outside audit", () => {
  it("hands no verdict to the audit window in enforce, where the refused tickets are dropped and not measured", async () => {
    const { ledger } = fakeLedger();

    await recordFactoryBudget(
      ledger,
      AT,
      budget({ mode: "enforce", refused: [11] }),
      READY,
    );

    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });
});

describe("recordFactoryBudget refuses with the ledger's rejection and the rerun that records it", () => {
  it("throws a queue error naming the rejected event and the rerun, when the ledger rejects a verdict", async () => {
    const { ledger } = fakeLedger();
    vi.mocked(recordFactoryVerdicts).mockResolvedValue("label too long");

    const recorded = recordFactoryBudget(
      ledger,
      AT,
      budget({ refused: [11] }),
      READY,
    );

    await expect(recorded).rejects.toBeInstanceOf(QueueError);
    await expect(recorded).rejects.toThrow("label too long");
    await expect(recorded).rejects.toThrow(RERUN);
  });
});

describe("recordFactoryBudgetFor records through the main checkout's ledger", () => {
  it("refuses with the ledger's own error, and records nothing, when the ledger cannot be opened", async () => {
    vi.mocked(openLedger).mockResolvedValue({ error: "no main checkout" });

    const recorded = recordFactoryBudgetFor(
      context,
      { mode: "audit", refused: [11] },
      READY,
    );

    await expect(recorded).rejects.toBeInstanceOf(QueueError);
    await expect(recorded).rejects.toThrow("no main checkout");
    expect(recordFactoryVerdicts).not.toHaveBeenCalled();
  });

  it("hands the verdicts to the ledger it opened, stamped at the clock's time", async () => {
    const { ledger } = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger });

    await recordFactoryBudgetFor(
      context,
      { mode: "audit", refused: [11] },
      READY,
    );

    expect(recordFactoryVerdicts).toHaveBeenCalledExactlyOnceWith(
      ledger,
      AT,
      [
        { ticket: 11, outcome: "refused" },
        { ticket: 12, outcome: "kept" },
      ],
      "queue",
    );
  });

  it("names the rerun with --record when the ledger rejects the event", async () => {
    const { ledger } = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger });
    vi.mocked(recordFactoryVerdicts).mockResolvedValue("label too long");

    const recorded = recordFactoryBudgetFor(
      context,
      { mode: "audit", refused: [11] },
      READY,
    );

    await expect(recorded).rejects.toThrow(RERUN);
  });
});
