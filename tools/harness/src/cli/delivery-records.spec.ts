import { describe, expect, it, vi } from "vitest";
import { deliveryRecords } from "./delivery-records.js";

const {
  rulesetCommands,
  statusCommand,
  judgeCommands,
  expandProofCommands,
  queueCommands,
  reviewCommands,
  prCommands,
  holdingCommands,
} = vi.hoisted(() => ({
  rulesetCommands: { ruleset: {} },
  statusCommand: {},
  judgeCommands: { judge: {} },
  expandProofCommands: { "expand-proof": {} },
  queueCommands: { queue: {} },
  reviewCommands: { review: {} },
  prCommands: { pr: {} },
  holdingCommands: { apply: {} },
}));

vi.mock("./holding-commands.js", () => ({ holdingCommands }));
vi.mock("../ruleset/index.js", () => ({ rulesetCommands }));
vi.mock("./status-command.js", () => ({ statusCommand }));
vi.mock("./judge-commands.js", () => ({
  judgeCommands,
  reviewCommands,
  prCommands,
}));
vi.mock("./judge-expand-proof-command.js", () => ({ expandProofCommands }));
vi.mock("./judge-queue-command.js", () => ({ queueCommands }));

describe("delivery records command map", () => {
  it("groups the delivery loop's records under exactly these domain words", () => {
    expect(Object.keys(deliveryRecords).sort()).toEqual([
      "holding",
      "judge",
      "main-red",
      "pr",
      "review",
      "ruleset",
      "status",
    ]);
  });

  it("maps ruleset, review and pr to their own command maps", () => {
    expect(deliveryRecords.ruleset).toBe(rulesetCommands);
    expect(deliveryRecords.review).toBe(reviewCommands);
    expect(deliveryRecords.pr).toBe(prCommands);
    expect(deliveryRecords.holding).toBe(holdingCommands);
  });

  it("maps judge to its command map with expand-proof and queue added", () => {
    expect(deliveryRecords.judge).toEqual({
      judge: {},
      "expand-proof": {},
      queue: {},
    });
  });

  it("gives status the empty command word, since it is the domain's only command", () => {
    expect(deliveryRecords.status).toEqual({ "": statusCommand });
  });
});
