import { describe, expect, it, vi } from "vitest";
import * as barrel from "./index.js";
import { buildQueue } from "./queue.js";

vi.mock("./queue.js", () => ({
  ESCALATION_MODEL: "m",
  ESCALATION_THRESHOLD: 2,
  buildQueue: vi.fn(),
  countSendBacks: vi.fn(),
  writerTier: vi.fn(),
}));

describe("the queue barrel", () => {
  it("exposes the domain's public names, and no file's internals", () => {
    expect(Object.keys(barrel).sort()).toEqual([
      "CRITICAL_ORDER_FLAG",
      "ESCALATION_MODEL",
      "ESCALATION_THRESHOLD",
      "FACTORY_BUDGET_FLAG",
      "FrontierError",
      "PAUSED_LABEL",
      "TICKET_QUEUE_FLAG",
      "UNBLOCKING_ADVICE",
 "VERDICT_CARRY_FLAG",
      "applyFactoryBudget",
      "buildFrontier",
      "buildQueue",
      "countSendBacks",
      "criticalOrderOn",
      "factoryBudgetOn",
      "factoryEventKindOf",
      "factoryWindowsOf",
      "flowLimitLines",
      "flowLimitRows",
      "isBudgeted",
      "isFactory",
      "itemsOf",
      "lanesReady",
      "planMergeQueue",
      "readReadyIssues",
      "readyOrder",
      "recordFactoryVerdicts",
      "runMergeQueue",
      "ticketQueueOn",
      "topProductOf",
      "unblockInputOf",
      "unblockOf",
 "verdictCarryOn",
      "writerTier",
    ]);
  });

  it("re-exports the unit's own function, not a copy", () => {
    expect(barrel.buildQueue).toBe(buildQueue);
  });
});
